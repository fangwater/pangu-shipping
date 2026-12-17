package main

import (
	"context"
	"crypto/ed25519"
	"database/sql"
	"embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"log"
	"net/http"
	"os"
	"os/signal"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"time"

	_ "github.com/jackc/pgx/v5/stdlib"
)

// Explicit list: never embed private snapshots or uploaded originals.
//
//go:embed openapi.json web/index.html web/assets/app.css web/assets/app.js web/assets/online.js web/assets/echarts.min.js
var assets embed.FS

var revision = "development"

const schema = `
CREATE TABLE IF NOT EXISTS shipping_imports (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 imported_at timestamptz NOT NULL DEFAULT now(), actor text NOT NULL, digest text NOT NULL, payload jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS shipping_state (
 singleton boolean PRIMARY KEY CHECK (singleton), version bigint NOT NULL DEFAULT 0,
 current_import bigint REFERENCES shipping_imports(id),
 thresholds jsonb NOT NULL DEFAULT '{"r1":15,"r8":0,"r2":20}'
);
INSERT INTO shipping_state(singleton) VALUES(true) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS shipping_reviews (
 bl text PRIMARY KEY, note text NOT NULL, actor text NOT NULL, reviewed_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS shipping_files (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, bl text NOT NULL, name text NOT NULL,
 label text NOT NULL, size bigint NOT NULL, digest text NOT NULL, actor text NOT NULL,
 uploaded_at timestamptz NOT NULL DEFAULT now(), removed_at timestamptz
);
ALTER TABLE shipping_files ADD COLUMN IF NOT EXISTS snapshot_id bigint REFERENCES shipping_imports(id);
CREATE UNIQUE INDEX IF NOT EXISTS shipping_current_name ON shipping_files(bl,name) WHERE removed_at IS NULL;
CREATE TABLE IF NOT EXISTS shipping_changes (
 version bigint PRIMARY KEY, actor text NOT NULL, action text NOT NULL, bl text NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT now()
);`

type server struct {
	db        *sql.DB
	admins    []string
	dir       string
	clientKey ed25519.PublicKey
}

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)
	defer stop()
	db, err := sql.Open("pgx", os.Getenv("DATABASE_URL"))
	if err != nil {
		log.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(8)
	key, err := base64.StdEncoding.DecodeString(os.Getenv("SHIPPING_WORKBUDDY_PUBLIC_KEY"))
	if err != nil || len(key) != ed25519.PublicKeySize {
		log.Fatal("invalid WorkBuddy public key")
	}
	app := server{db, strings.Fields(os.Getenv("SHIPPING_ADMINS")), os.Getenv("SHIPPING_UPLOADS"), key}
	if len(app.admins) == 0 || app.dir == "" || os.Getenv("DATABASE_URL") == "" {
		log.Fatal("missing shipping configuration")
	}
	if err = os.MkdirAll(app.dir, 0700); err != nil {
		log.Fatal(err)
	}
	if _, err = db.ExecContext(ctx, schema); err != nil {
		log.Fatal(err)
	}
	addr := os.Getenv("SHIPPING_ADDR")
	if addr == "" {
		addr = "127.0.0.1:18131"
	}
	h := http.Server{Addr: addr, Handler: app.routes(), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 2 * time.Minute, WriteTimeout: 3 * time.Minute, IdleTimeout: 60 * time.Second}
	go func() {
		<-ctx.Done()
		c, cancel := context.WithTimeout(context.Background(), 20*time.Second)
		defer cancel()
		_ = h.Shutdown(c)
	}()
	if err = h.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}

func output(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	if err := json.NewEncoder(w).Encode(v); err != nil {
		log.Printf("encode response: %v", err)
	}
}
func failed(w http.ResponseWriter, err error) {
	log.Printf("shipping operation failed: %T", err)
	http.Error(w, "航运数据读写失败", 500)
}

func (s *server) routes() http.Handler {
	api := s.apiRoutes()
	mux := http.NewServeMux()
	web, _ := fs.Sub(assets, "web")
	mux.Handle("GET /", http.FileServerFS(web))
	mux.HandleFunc("GET /api/state", s.read)
	mux.HandleFunc("GET /api/files/{id}", s.download)
	for _, route := range []string{"PUT /api/review", "DELETE /api/review", "PUT /api/threshold", "POST /api/files", "DELETE /api/files"} {
		mux.HandleFunc(route, s.write)
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "private, no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'none'")
		if r.URL.Path == "/api/health" && r.Method == "GET" {
			if err := s.db.PingContext(r.Context()); err != nil {
				failed(w, err)
				return
			}
			output(w, map[string]string{"revision": revision})
			return
		}
		if strings.HasPrefix(r.URL.Path, "/api/v1/") {
			api.ServeHTTP(w, r)
			return
		}
		user, role := r.Header.Get("X-Shipping-User"), r.Header.Get("X-Pangu-Role")
		admin := role == "admin" && slices.Contains(s.admins, user)
		writable := admin || role == "write"
		if user == "" || (!writable && (role != "read" || (r.Method != "GET" && r.Method != "HEAD"))) {
			http.Error(w, "无航运访问权限", 403)
			return
		}
		if r.Method != "GET" && r.Method != "HEAD" && (r.Header.Get("X-Shipping-Request") != "1" || r.Header.Get("Sec-Fetch-Site") == "cross-site" || (r.Header.Get("Origin") != "" && r.Header.Get("Origin") != "https://"+r.Host)) {
			http.Error(w, "请求来源无效", 403)
			return
		}
		if r.URL.Path == "/assets/" {
			http.NotFound(w, r)
			return
		}
		mux.ServeHTTP(w, r)
	})
}

func (s *server) read(w http.ResponseWriter, r *http.Request) {
	const query = `
 SELECT jsonb_build_object(
 'canWrite', $1::boolean, 'version', st.version, 'dataset', d.payload, 'thresholds', st.thresholds,
 'reviews',COALESCE((SELECT jsonb_object_agg(bl,jsonb_build_object(
 'at',to_char(reviewed_at AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD HH24:MI'),'note',note,'actor',actor))
 FROM shipping_reviews),'{}'),
 'uploads', COALESCE((SELECT jsonb_object_agg(bl,files) FROM
 (SELECT bl,jsonb_agg(jsonb_build_object('name',name,'id',id,'typeLabel',label,'size',size,'status','ok') ORDER BY id) files
 FROM shipping_files WHERE removed_at IS NULL GROUP BY bl) u),'{}'))
 FROM shipping_state st LEFT JOIN shipping_imports d ON st.current_import=d.id`
	var b []byte
	if err := s.db.QueryRowContext(r.Context(), query, r.Header.Get("X-Pangu-Role") != "read").Scan(&b); err != nil {
		failed(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	_, _ = w.Write(b)
}

type badInput string

func (e badInput) Error() string { return string(e) }

type change struct {
	tx        *sql.Tx
	actor, bl string
}

func (s *server) write(w http.ResponseWriter, r *http.Request) {
	ctx := r.Context()
	expected, err := strconv.ParseInt(r.Header.Get("X-Shipping-Version"), 10, 64)
	if err != nil {
		http.Error(w, "缺少数据版本", 400)
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 50<<20)
	data, err := io.ReadAll(r.Body)
	if err != nil {
		http.Error(w, "读取失败或文件超过 50 MB", 413)
		return
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		failed(w, err)
		return
	}
	defer tx.Rollback()
	var version int64
	err = tx.QueryRowContext(ctx, "SELECT version FROM shipping_state FOR UPDATE").Scan(&version)
	if err != nil {
		failed(w, err)
		return
	}
	if version != expected {
		http.Error(w, "数据已更新，请刷新后重试", 409)
		return
	}
	c := change{tx, r.Header.Get("X-Shipping-User"), r.URL.Query().Get("bl")}
	action := r.Method + " " + r.URL.Path
	if r.URL.Path != "/api/threshold" {
		entry, err := c.shipment(ctx)
		if errors.Is(err, sql.ErrNoRows) {
			http.Error(w, "提单不存在", 404)
			return
		}
		if err != nil {
			failed(w, err)
			return
		}
		if action == "POST /api/files" {
			name, label := r.URL.Query().Get("name"), r.URL.Query().Get("label")
			if err := validateFile(entry, name, label, data); err != nil {
				http.Error(w, err.Error(), 400)
				return
			}
			file := newFileInfo(c.bl, name, label, data)
			if err := s.storeFile(ctx, c, &file, data); err != nil {
				failed(w, err)
				return
			}
		}
	}
	var result json.RawMessage
	switch action {
	case "PUT /api/review":
		var v struct{ Note *string }
		if json.Unmarshal(data, &v) != nil || v.Note == nil || len(*v.Note) > 12000 {
			err = badInput("复核备注无效")
			break
		}
		err = tx.QueryRowContext(ctx, `INSERT INTO shipping_reviews(bl,note,actor) VALUES ($1,$2,$3)
    ON CONFLICT(bl) DO UPDATE SET note=excluded.note,actor=excluded.actor,reviewed_at=now()
    RETURNING jsonb_build_object('at',to_char(reviewed_at AT TIME ZONE 'Asia/Shanghai','YYYY-MM-DD HH24:MI'),'note',note,'actor',actor)`, c.bl, *v.Note, c.actor).Scan(&result)
	case "DELETE /api/review":
		_, err = tx.ExecContext(ctx, "DELETE FROM shipping_reviews WHERE bl=$1", c.bl)
	case "PUT /api/threshold":
		var v struct {
			Key   string
			Value *float64
		}
		if json.Unmarshal(data, &v) != nil || !slices.Contains([]string{"r1", "r2", "r8"}, v.Key) || v.Value == nil || *v.Value < 0 || *v.Value > 100 || (v.Key == "r8" && *v.Value > 50) {
			err = badInput("阈值超出范围")
			break
		}
		_, err = tx.ExecContext(ctx, `UPDATE shipping_state SET thresholds=jsonb_set(thresholds,ARRAY[$1::text],to_jsonb($2::float8))`, v.Key, *v.Value)
	case "DELETE /api/files":
		id, _ := strconv.ParseInt(r.URL.Query().Get("id"), 10, 64)
		var res sql.Result
		res, err = tx.ExecContext(ctx, "UPDATE shipping_files SET removed_at=now() WHERE bl=$1 AND id=$2 AND removed_at IS NULL", c.bl, id)
		if err == nil {
			if n, _ := res.RowsAffected(); n == 0 {
				err = badInput("文件不存在")
			}
		}
	}
	if err == nil && r.URL.Path == "/api/files" {
		err = tx.QueryRowContext(ctx, `SELECT COALESCE(jsonb_agg(jsonb_build_object('name',name,'id',id,'typeLabel',label,'size',size,'status','ok') ORDER BY id),'[]')
   FROM shipping_files WHERE bl=$1 AND removed_at IS NULL`, c.bl).Scan(&result)
	}
	if err != nil {
		var bad badInput
		if errors.As(err, &bad) {
			http.Error(w, bad.Error(), 400)
		} else {
			failed(w, err)
		}
		return
	}
	version++
	if err = c.commit(ctx, version, action); err != nil {
		failed(w, err)
		return
	}
	output(w, map[string]any{"version": version, "result": result})
}
