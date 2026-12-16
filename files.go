package main

import (
	"crypto/sha256"
	"database/sql"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"
)

type fileInfo struct {
	ID         int64  `json:"id"`
	SnapshotID int64  `json:"snapshotId"`
	BL         string `json:"bl"`
	Name       string `json:"name"`
	Label      string `json:"label"`
	Size       int    `json:"size"`
	SHA256     string `json:"sha256"`
	Status     string `json:"status"`
}

func newFileInfo(bl, name, label string, data []byte) fileInfo {
	return fileInfo{BL: bl, Name: name, Label: label, Size: len(data), SHA256: fmt.Sprintf("%x", sha256.Sum256(data)), Status: "uploaded"}
}

const activeFiles = `SELECT id,coalesce(snapshot_id,0),bl,name,label,size,digest FROM shipping_files WHERE removed_at IS NULL AND `

func (f *fileInfo) scan(row *sql.Row) error {
	f.Status = "uploaded"
	return row.Scan(&f.ID, &f.SnapshotID, &f.BL, &f.Name, &f.Label, &f.Size, &f.SHA256)
}

func (s *server) fileStatus(w http.ResponseWriter, r *http.Request) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id < 1 {
		problem(w, 400, "附件 ID 无效")
		return
	}
	var f fileInfo
	err = f.scan(s.db.QueryRowContext(r.Context(), activeFiles+"id=$1", id))
	if errors.Is(err, sql.ErrNoRows) {
		problem(w, 404, "附件不存在")
		return
	}
	if err != nil {
		problem(w, 500, "读取附件记录失败")
		return
	}
	output(w, f)
}

type fileForm struct {
	bl, name, label string
	snapshotID      int64
	data            []byte
}

func (f *fileForm) read(w http.ResponseWriter, r *http.Request) (int, string) {
	const limit = 50 << 20
	typ, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || typ != "multipart/form-data" {
		return 415, "仅支持 multipart/form-data"
	}
	r.Body = http.MaxBytesReader(w, r.Body, limit+(1<<20))
	parts, err := r.MultipartReader()
	if err != nil {
		return 400, "缺少表单边界"
	}
	seen := map[string]bool{}
	for {
		part, err := parts.NextRawPart()
		if err == io.EOF {
			break
		}
		if err != nil {
			return 400, "附件表单无效"
		}
		key := part.FormName()
		_, params, err := mime.ParseMediaType(part.Header.Get("Content-Disposition"))
		if err != nil || seen[key] || part.Header.Get("Content-Transfer-Encoding") != "" {
			return 400, "附件表单字段无效或重复"
		}
		seen[key] = true
		if key == "file" {
			f.name = params["filename"]
			if f.name == "" || f.name != part.FileName() {
				return 422, "附件文件名无效"
			}
			f.data, err = io.ReadAll(io.LimitReader(part, limit+1))
			if len(f.data) > limit {
				return 413, "附件超过 50 MiB"
			}
			if err != nil {
				return 400, "附件内容不完整"
			}
			continue
		}
		value, err := io.ReadAll(io.LimitReader(part, 513))
		if err != nil || len(value) > 512 || part.FileName() != "" || !utf8.Valid(value) || strings.ContainsRune(string(value), 0) {
			return 400, "附件表单字段无效"
		}
		switch key {
		case "bl":
			f.bl = string(value)
		case "label":
			f.label = string(value)
		case "snapshotId":
			f.snapshotID, err = strconv.ParseInt(string(value), 10, 64)
			if err != nil {
				return 422, "截面 ID 无效"
			}
		default:
			return 400, "未知表单字段"
		}
	}
	if strings.TrimSpace(f.bl) == "" || f.snapshotID < 1 || len(f.data) == 0 {
		return 422, "必须提供 bl、snapshotId 和 file"
	}
	return 0, ""
}

func (s *server) uploadFile(w http.ResponseWriter, r *http.Request) {
	var form fileForm
	if code, msg := form.read(w, r); code != 0 {
		problem(w, code, msg)
		return
	}
	file := newFileInfo(form.bl, form.name, form.label, form.data)
	ctx := r.Context()
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		problem(w, 500, "附件读写失败")
		return
	}
	defer tx.Rollback()
	var version, current int64
	err = tx.QueryRowContext(ctx, "SELECT version,coalesce(current_import,0) FROM shipping_state FOR UPDATE").Scan(&version, &current)
	if err != nil {
		problem(w, 500, "读取截面失败")
		return
	}
	if current != form.snapshotID {
		problem(w, 409, "截面已变更或不存在")
		return
	}
	c := change{tx, "WorkBuddy", file.BL}
	entry, err := c.shipment(ctx)
	if errors.Is(err, sql.ErrNoRows) {
		problem(w, 404, "当前截面中没有该提单")
		return
	}
	if err != nil {
		problem(w, 500, "读取提单失败")
		return
	}
	if err = validateFile(entry, file.Name, file.Label, form.data); err != nil {
		problem(w, 422, err.Error())
		return
	}
	// All writers hold the state lock, including the browser's replacement path.
	var prior fileInfo
	err = prior.scan(tx.QueryRowContext(ctx, activeFiles+"bl=$1 AND name=$2", file.BL, file.Name))
	if err == nil {
		if prior.SHA256 != file.SHA256 || prior.Label != file.Label {
			problem(w, 409, "同名附件的内容或标签不同")
			return
		}
		prior.Status = "unchanged"
		output(w, prior)
		return
	}
	if !errors.Is(err, sql.ErrNoRows) {
		problem(w, 500, "读取附件记录失败")
		return
	}
	if err = s.storeFile(ctx, c, &file, form.data); err != nil {
		problem(w, 500, "附件写入失败")
		return
	}
	if err = c.commit(ctx, version+1, "POST /api/v1/files"); err != nil {
		problem(w, 500, "附件登记失败")
		return
	}
	w.Header().Set("Location", fmt.Sprintf("files/%d", file.ID))
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(http.StatusCreated)
	output(w, file)
}
