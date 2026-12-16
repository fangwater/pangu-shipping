package main

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"mime"
	"strings"

	"net/http"

	"strconv"
)

type importResult struct {
	ID        int64  `json:"id"`
	Status    string `json:"status"`
	Version   int64  `json:"version"`
	Date      string `json:"date"`
	Shipments int    `json:"shipments"`
	Fees      int    `json:"fees"`
	SHA256    string `json:"sha256"`
}

func (s *server) importStatus(w http.ResponseWriter, r *http.Request) {
	date := r.PathValue("date")
	if date != "current" && !validDate(date) {
		problem(w, 400, "日期必须为 YYYY-MM-DD")
		return
	}
	var b []byte
	var id int64
	err := s.db.QueryRowContext(r.Context(), `SELECT coalesce(i.id,0),jsonb_build_object('id',coalesce(i.id,0),'status',case when i.id is null then 'empty' else 'imported' end,
 'version',s.version,'date',i.payload->>'today','shipments',coalesce(jsonb_array_length(i.payload->'shipments'),0),
 'fees',coalesce((SELECT sum(jsonb_array_length(t->'fees')) FROM jsonb_array_elements(i.payload->'shipments') t),0),
 'sha256',i.digest,'importedAt',i.imported_at) FROM shipping_state s LEFT JOIN LATERAL
 (SELECT * FROM shipping_imports d WHERE CASE WHEN $1::text='current' THEN d.id=s.current_import ELSE d.payload->>'today'=$1 END ORDER BY d.id DESC LIMIT 1) i ON true`, date).Scan(&id, &b)
	if err != nil {
		problem(w, 500, "读取截面失败")
		return
	}
	if id == 0 && date != "current" {
		problem(w, 404, "该日没有截面")
		return
	}
	w.Header().Set("ETag", fmt.Sprintf(`"%d"`, id))
	output(w, json.RawMessage(b))
}
func (s *server) importRequest(w http.ResponseWriter, r *http.Request) {
	api := strings.HasPrefix(r.URL.Path, "/api/v1/")
	if api {
		typ, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
		if typ != "application/json" {
			problem(w, 415, "仅支持 application/json")
			return
		}
	}
	raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 50<<20))
	if err != nil {
		problem(w, 413, "文件读取失败或超过 50 MB")
		return
	}
	if api && !json.Valid(raw) {
		problem(w, 400, "请求体必须是 JSON 对象")
		return
	}
	data, err := dataset(raw)
	if err != nil {
		problem(w, 422, err.Error())
		return
	}
	var doc struct {
		Today     string
		Shipments []struct{ Fees []json.RawMessage }
	}
	if err = json.Unmarshal(data, &doc); err != nil {
		problem(w, 422, "航运数据格式无效")
		return
	}
	result := importResult{Date: doc.Today, Shipments: len(doc.Shipments), SHA256: fmt.Sprintf("%x", sha256.Sum256(raw))}
	for _, entry := range doc.Shipments {
		result.Fees += len(entry.Fees)
	}
	if api && r.Method == "PUT" && r.PathValue("date") != result.Date {
		problem(w, 422, "路径日期与 today 不一致")
		return
	}
	ctx := r.Context()
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		problem(w, 500, "截面读写失败")
		return
	}
	defer tx.Rollback()
	var last, lastDigest string
	var same bool
	err = tx.QueryRowContext(ctx, `SELECT s.version,coalesce(i.id,0),coalesce(i.payload->>'today',''),coalesce(i.digest,''),coalesce(i.payload=$1::jsonb,false)
 FROM shipping_state s LEFT JOIN shipping_imports i ON s.current_import=i.id FOR UPDATE OF s`, string(data)).Scan(&result.Version, &result.ID, &last, &lastDigest, &same)
	if err != nil {
		problem(w, 500, "截面读写失败")
		return
	}
	actor := r.Header.Get("X-Shipping-User")
	if api {
		actor = "WorkBuddy"
	} else {
		expected, e := strconv.ParseInt(r.Header.Get("X-Shipping-Version"), 10, 64)
		if e != nil || result.Version != expected {
			problem(w, 409, "数据已更新，请刷新后重试")
			return
		}
	}
	if result.Date < last {
		problem(w, 409, "导入日期早于当前数据版本 "+last)
		return
	}
	if api && r.Method == "PUT" && !same {
		if result.Date == last {
			if r.Header.Get("If-Match") == "" {
				problem(w, 428, "同日修订必须提供 If-Match")
				return
			}
			if r.Header.Get("If-Match") != fmt.Sprintf(`"%d"`, result.ID) {
				problem(w, 412, "该日截面已更新")
				return
			}
		} else if r.Header.Get("If-Match") != "" {
			problem(w, 412, "该日截面不存在")
			return
		}
	}
	if (api && r.Method == "POST") || same {
		result.Status = "validated"
		if same {
			result.Status = "unchanged"
			result.SHA256 = lastDigest
			w.Header().Set("ETag", fmt.Sprintf(`"%d"`, result.ID))
		}
		output(w, result)
		return
	}
	c := change{tx, actor, ""}
	if err = c.importData(ctx, data, result.SHA256, &result.ID); err != nil {
		problem(w, 500, "截面读写失败")
		return
	}
	result.Version++
	if err = c.commit(ctx, result.Version, r.Method+" "+r.URL.Path); err != nil {
		problem(w, 500, "截面读写失败")
		return
	}
	result.Status = "imported"
	w.Header().Set("ETag", fmt.Sprintf(`"%d"`, result.ID))
	if api && last != result.Date {
		w.Header().Set("Content-Type", "application/json; charset=utf-8")
		w.Header().Set("Location", result.Date)
		w.WriteHeader(http.StatusCreated)
	}
	output(w, result)
}

func (c change) commit(ctx context.Context, version int64, action string) error {
	if _, err := c.tx.ExecContext(ctx, "UPDATE shipping_state SET version=$1", version); err != nil {
		return err
	}
	if _, err := c.tx.ExecContext(ctx, "INSERT INTO shipping_changes(version,actor,action,bl) VALUES ($1,$2,$3,$4)", version, c.actor, action, c.bl); err != nil {
		return err
	}
	return c.tx.Commit()
}
