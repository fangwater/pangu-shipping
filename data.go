package main

import (
	"archive/zip"
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

type shipment struct {
	BL               string
	Container, Order any
	Pack             *struct {
		Container, ContainerResolved any
		Slots                        map[string]json.RawMessage
		Missing                      []string
	}
	Fees, Issues, Cartage []json.RawMessage
	Seg                   map[string]json.RawMessage
}

var markup = regexp.MustCompile(`(?i)<[a-z!/][^>]*>`)

func objects(items []json.RawMessage) bool {
	for _, v := range items {
		if len(v) == 0 || v[0] != '{' {
			return false
		}
	}
	return true
}
func checkText(b []byte) error {
	dec := json.NewDecoder(bytes.NewReader(b))
	dec.UseNumber()
	for {
		tok, err := dec.Token()
		if errors.Is(err, io.EOF) {
			return nil
		}
		if err != nil {
			return badInput("JSON 格式错误")
		}
		if str, ok := tok.(string); ok && (strings.ContainsRune(str, 0) || markup.MatchString(str)) {
			return badInput("数据含无效字符或 HTML 标签")
		}
	}
}

func dataset(b []byte) ([]byte, error) {
	var d struct {
		Today                                             string
		Meta                                              map[string]json.RawMessage
		Segs                                              []string
		Shipments                                         []shipment
		Issues, Tracking, Payments, Cartage, Contract, Fx []json.RawMessage
	}
	if !utf8.Valid(b) || json.Unmarshal(b, &d) != nil {
		return nil, badInput("截面必须为 UTF-8 JSON 对象")
	}
	var fields map[string]json.RawMessage
	if json.Unmarshal(b, &fields) != nil {
		return nil, badInput("数据格式无效")
	}
	for _, key := range []string{"today", "meta", "segs", "shipments", "issues", "tracking", "payments", "cartage", "contract", "fx"} {
		if fields[key] == nil {
			return nil, badInput("缺少字段 " + key)
		}
	}
	for _, list := range [][]json.RawMessage{d.Issues, d.Tracking, d.Payments, d.Cartage, d.Contract, d.Fx} {
		if !objects(list) {
			return nil, badInput("数据列表必须由对象组成")
		}
	}
	// Reject embedded HTML in fields destined for the legacy HTML views.
	if err := checkText(b); err != nil {
		return nil, err
	}
	if _, err := time.Parse("2006-01-02", d.Today); err != nil {
		return nil, badInput("缺少有效的业务日期 today")
	}
	if d.Meta == nil || len(d.Segs) == 0 || len(d.Shipments) == 0 || d.Issues == nil || d.Tracking == nil || d.Payments == nil || d.Cartage == nil || d.Contract == nil || d.Fx == nil {
		return nil, badInput("数据缺失，需包含 meta、segs、shipments、issues、tracking、payments、cartage、contract 和 fx")
	}
	seen := map[string]bool{}
	for i, s := range d.Shipments {
		if strings.TrimSpace(s.BL) == "" || len(s.BL) > 512 || seen[s.BL] || s.Fees == nil || s.Seg == nil || s.Pack == nil || s.Pack.Slots == nil || s.Pack.Missing == nil || s.Issues == nil || s.Cartage == nil {
			return nil, badInput(fmt.Sprintf("第 %d 票提单号缺失、重复或资料包结构不完整", i+1))
		}
		if !objects(s.Fees) || !objects(s.Issues) || !objects(s.Cartage) {
			return nil, badInput(fmt.Sprintf("第 %d 票明细格式错误", i+1))
		}
		seen[s.BL] = true
	}
	return b, nil
}

func (c change) importData(ctx context.Context, b []byte, digest string, newID *int64) error {
	var id int64
	err := c.tx.QueryRowContext(ctx, `INSERT INTO shipping_imports(actor,payload,digest) VALUES($1,$2::jsonb,$3) RETURNING id`, c.actor, string(b), digest).Scan(&id)
	if err != nil {
		return err
	}
	*newID = id
	// Keep a review only if the entire shipment is unchanged.
	_, err = c.tx.ExecContext(ctx, `DELETE FROM shipping_reviews r WHERE NOT EXISTS(
 SELECT 1 FROM shipping_state st JOIN shipping_imports prev ON prev.id=st.current_import,
 shipping_imports next, jsonb_array_elements(prev.payload->'shipments') p, jsonb_array_elements(next.payload->'shipments') n
 WHERE next.id=$1 AND p->>'bl'=r.bl AND n->>'bl'=r.bl AND p=n)`, id)
	if err != nil {
		return err
	}
	_, err = c.tx.ExecContext(ctx, "UPDATE shipping_state SET current_import=$1", id)
	return err
}

func validFile(name string, b []byte) bool {
	switch strings.ToLower(filepath.Ext(name)) {
	case ".pdf":
		return bytes.HasPrefix(b, []byte("%PDF-"))
	case ".jpg", ".jpeg":
		return bytes.HasPrefix(b, []byte{255, 216, 255})
	case ".png":
		return bytes.HasPrefix(b, []byte("\x89PNG\r\n\x1a\n"))
	case ".ofd":
		z, err := zip.NewReader(bytes.NewReader(b), int64(len(b)))
		if err == nil {
			for _, f := range z.File {
				if f.Name == "OFD.xml" {
					return true
				}
			}
		}
	}
	return false
}

func (c change) shipment(ctx context.Context) (shipment, error) {
	var entry shipment
	var raw []byte
	err := c.tx.QueryRowContext(ctx, `SELECT t FROM shipping_imports d,shipping_state st,
   jsonb_array_elements(d.payload->'shipments') t WHERE d.id=st.current_import AND t->>'bl'=$1`, c.bl).Scan(&raw)
	if err == nil {
		err = json.Unmarshal(raw, &entry)
	}
	return entry, err
}

func validateFile(sh shipment, name, label string, b []byte) error {
	if !utf8.ValidString(name) || !utf8.ValidString(label) || strings.ContainsRune(label, 0) || len(name) > 255 || strings.ContainsAny(name, "/\\\x00\r\n") || len(label) > 96 || !validFile(name, b) {
		return badInput("文件名、格式或文件头无效")
	}
	matched := false
	for _, v := range []any{sh.BL, sh.Container, sh.Order, sh.Pack.Container, sh.Pack.ContainerResolved} {
		if v != nil && strings.TrimSpace(fmt.Sprint(v)) != "" && strings.Contains(name, fmt.Sprint(v)) {
			matched = true
			break
		}
	}
	if !matched {
		return badInput("文件名未包含本票柜号、提单号或托单号")
	}
	return nil
}

func (s *server) storeFile(ctx context.Context, c change, file *fileInfo, b []byte) error {
	hash := file.SHA256
	f, err := os.CreateTemp(s.dir, ".partial-")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	_, err = f.Write(b)
	if err == nil {
		err = f.Sync()
	}
	if e := f.Close(); err == nil {
		err = e
	}
	if err != nil {
		return err
	}
	if err = os.Rename(f.Name(), filepath.Join(s.dir, hash)); err != nil {
		return err
	}
	_, err = c.tx.ExecContext(ctx, "UPDATE shipping_files SET removed_at=now() WHERE bl=$1 AND name=$2 AND removed_at IS NULL", c.bl, file.Name)
	if err != nil {
		return err
	}
	return c.tx.QueryRowContext(ctx, `INSERT INTO shipping_files(bl,name,label,size,digest,actor,snapshot_id)
 SELECT $1,$2,$3,$4,$5,$6,current_import FROM shipping_state RETURNING id,snapshot_id`, c.bl, file.Name, file.Label, len(b), hash, c.actor).Scan(&file.ID, &file.SnapshotID)
}

func (s *server) download(w http.ResponseWriter, r *http.Request) {
	id, _ := strconv.ParseInt(r.PathValue("id"), 10, 64)
	var hash, name string
	err := s.db.QueryRowContext(r.Context(), "SELECT digest,name FROM shipping_files WHERE id=$1 AND removed_at IS NULL", id).Scan(&hash, &name)
	if errors.Is(err, sql.ErrNoRows) {
		http.NotFound(w, r)
		return
	}
	if err != nil {
		failed(w, err)
		return
	}
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": name}))
	w.Header().Set("Content-Type", "application/octet-stream")
	http.ServeFile(w, r, filepath.Join(s.dir, hash))
}
