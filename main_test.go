package main

import (
	"bytes"
	"crypto/ed25519"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"
)

const example = `{"today":"2026-01-01","meta":{},"segs":["test"],"shipments":[{"bl":"TEST","fees":[],"seg":{},"cartage":[],"issues":[],"pack":{"slots":{},"missing":[]}}],"issues":[],"tracking":[],"payments":[],"cartage":[],"contract":[],"fx":[]}`

func TestDataset(t *testing.T) {
	if _, err := dataset([]byte(example)); err != nil {
		t.Fatal(err)
	}
	for _, input := range []string{"window.HEADWAY = " + example + ";", "// generated\n" + example, "/*a*/" + example, example + ";", "{}", example + "alert(1)", strings.Replace(example, "TEST", "", 1), strings.Replace(example, "2026-01-01", "bad", 1)} {
		if _, err := dataset([]byte(input)); err == nil {
			t.Fatal("unexpected valid document")
		}
	}
}

func testDB(t *testing.T) *sql.DB {
	t.Helper()
	url := os.Getenv("SHIPPING_TEST_DATABASE")
	if url == "" {
		t.Skip("no disposable database configured")
	}
	db, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { db.Close() })
	db.SetMaxOpenConns(1)
	var name string
	if err = db.QueryRow("select current_database()").Scan(&name); err != nil || !strings.HasPrefix(name, "pangu_shipping_test_") {
		t.Fatal("requires test database", err)
	}
	if _, err = db.Exec("CREATE TEMP TABLE scope_check(id int); SET search_path TO pg_temp;" + schema); err != nil {
		t.Fatal(err)
	}
	return db
}

func TestPostgres(t *testing.T) {
	db := testDB(t)
	key, priv, _ := ed25519.GenerateKey(nil)
	s := server{db, []string{"tester"}, t.TempDir(), key}
	web, private := s.routes(), s.routes()
	req := func(h http.Handler, method, url, body string, version, code int) string {
		t.Helper()
		r := httptest.NewRequest(method, url, strings.NewReader(body))
		if strings.HasPrefix(url, "/api/v1/") && version != -2 {
			r.Header.Set("Authorization", token(priv, time.Now().Unix()))
			r.Header.Set("Content-Type", "application/json")
			if version < -2 {
				r.Header.Set("If-Match", fmt.Sprintf(`"%d"`, -version-2))
			}
		}
		if version >= 0 {
			r.Header.Set("X-Pangu-Role", "admin")
			r.Header.Set("X-Shipping-User", "tester")
			r.Header.Set("X-Shipping-Request", "1")
			r.Header.Set("X-Shipping-Version", strconv.Itoa(version))
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		if w.Code != code {
			t.Fatalf("%s %s status %d expected %d %s", method, url, w.Code, code, w.Body.String())
		}
		return w.Body.String()
	}
	req(web, "GET", "/api/state", "", -1, 403)
	raw := example
	req(web, "GET", "/assets/data.js", "", 0, 404)
	req(web, "POST", "/api/import", example, 0, 405)
	req(web, "POST", "/api/import", "window.HEADWAY = "+example+";", 0, 405)
	path := "/api/v1/snapshots/2026-01-01"
	req(private, "GET", "/api/v1/snapshots/current", "", -2, 401)
	req(private, "GET", "/api/v1/snapshots/current", "", -1, 200)
	req(private, "GET", path, "", -1, 404)
	req(private, "PUT", path, "invalid", -1, 400)
	req(private, "PUT", path, "window.HEADWAY = "+example+";", -1, 400)
	req(private, "POST", "/api/v1/snapshots/validate", example+";", -1, 400)
	r := httptest.NewRequest("PUT", path, strings.NewReader(example))
	r.Header.Set("Authorization", token(priv, time.Now().Unix()))
	r.Header.Set("Content-Type", "application/javascript")
	w := httptest.NewRecorder()
	private.ServeHTTP(w, r)
	if w.Code != 415 {
		t.Fatal("script MIME type accepted")
	}
	req(private, "PUT", path, "{}", -1, 422)
	req(private, "POST", "/api/v1/snapshots/validate", raw, -1, 200)
	req(private, "GET", path, "", -1, 404)
	req(private, "PUT", path, raw, -1, 201)
	req(private, "GET", path, "", -1, 200)
	if !strings.Contains(req(private, "PUT", path, raw, -1, 200), "unchanged") {
		t.Error("not idempotent")
	}
	req(web, "PUT", "/api/review?bl=TEST", `{"note":"OK"}`, 1, 200)
	req(web, "PUT", "/api/threshold", `{"key":"r1","value":5}`, 1, 409)
	req(web, "PUT", "/api/threshold", `{"key":"r1","value":5}`, 2, 200)
	req(web, "POST", "/api/files?bl=TEST&name=TEST.pdf", "invalid", 3, 400)
	req(web, "POST", "/api/files?bl=TEST&name=TEST.pdf", "%PDF-1.4", 3, 200)
	if req(web, "GET", "/api/files/1", "", 4, 200) != "%PDF-1.4" {
		t.Fatal("wrong download")
	}
	req(web, "DELETE", "/api/files?bl=TEST&id=1", "", 4, 200)
	req(web, "GET", "/api/files/1", "", 5, 404)
	req(private, "PUT", "/api/v1/snapshots/2025-01-01", strings.Replace(raw, "2026", "2025", 1), -1, 409)
	req(private, "PUT", "/api/v1/snapshots/2027-01-01", strings.Replace(raw, "2026", "2027", 1), -1, 201)
	var state struct {
		Reviews    map[string]any
		Thresholds map[string]int
	}
	if err := json.Unmarshal([]byte(req(web, "GET", "/api/state", "", 6, 200)), &state); err != nil || state.Reviews["TEST"] == nil || state.Thresholds["r1"] != 5 {
		t.Fatal("persistence", err)
	}
	changed := strings.Replace(strings.Replace(raw, "2026", "2027", 1), `"fees":[]`, `"fees":[{}]`, 1)
	next := "/api/v1/snapshots/2027-01-01"
	req(private, "PUT", next, changed, -1, 428)
	req(private, "PUT", next, changed, -3, 412)
	req(private, "PUT", next, changed, -4, 200)
	if strings.Contains(req(web, "GET", "/api/state", "", 7, 200), `"note"`) {
		t.Fatal("changed bill retained review")
	}
	req(private, "POST", "/api/v1/files", "", -2, 401)
	req(private, "POST", "/api/v1/files", "{}", -1, 415)
	req(private, "GET", "/api/v1/files/2", "", -2, 401)
	req(private, "GET", "/api/v1/files/2", "", -1, 404)
	upload := func(snapshot, bl, name, body string, code int) fileInfo {
		t.Helper()
		var buf bytes.Buffer
		m := multipart.NewWriter(&buf)
		m.WriteField("snapshotId", snapshot)
		m.WriteField("bl", bl)
		m.WriteField("label", "发票")
		part, err := m.CreateFormFile("file", name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err = part.Write([]byte(body)); err != nil {
			t.Fatal(err)
		}
		if err = m.Close(); err != nil {
			t.Fatal(err)
		}
		r := httptest.NewRequest("POST", "/api/v1/files", &buf)
		r.Header.Set("Authorization", token(priv, time.Now().Unix()))
		r.Header.Set("Content-Type", m.FormDataContentType())
		w := httptest.NewRecorder()
		private.ServeHTTP(w, r)
		if w.Code != code || !json.Valid(w.Body.Bytes()) {
			t.Fatalf("file upload got %d want %d: %s", w.Code, code, w.Body.String())
		}
		var info fileInfo
		if code < 300 {
			if err = json.Unmarshal(w.Body.Bytes(), &info); err != nil {
				t.Fatal(err)
			}
		}
		return info
	}
	const namePDF = "TEST-发票.pdf"
	const pdf = "%PDF-1.5"
	upload("2", "TEST", namePDF, pdf, 409)
	upload("3", "MISSING", namePDF, pdf, 404)
	upload("3", "TEST", "data.js", example, 422)
	upload("3", "TEST", namePDF, example, 422)
	upload("3", "TEST", "OTHER.pdf", pdf, 422)
	upload("3", "TEST", "../TEST.pdf", pdf, 422)
	f := upload("3", "TEST", namePDF, pdf, 201)
	if f.ID != 2 || f.SnapshotID != 3 || f.BL != "TEST" || f.Name != namePDF || f.Label != "发票" || f.Size != len(pdf) || f.SHA256 != fmt.Sprintf("%x", sha256.Sum256([]byte(pdf))) || f.Status != "uploaded" {
		t.Fatalf("file receipt %+v", f)
	}
	retry := upload("3", "TEST", namePDF, pdf, 200)
	if retry.ID != f.ID || retry.Status != "unchanged" {
		t.Fatal("duplicate upload")
	}
	upload("3", "TEST", namePDF, pdf+" changed", 409)
	var metadata fileInfo
	if json.Unmarshal([]byte(req(private, "GET", "/api/v1/files/2", "", -1, 200)), &metadata) != nil || metadata != f {
		t.Fatal("file metadata")
	}
	if req(web, "GET", "/api/files/2", "", 8, 200) != pdf {
		t.Fatal("original overwritten")
	}
	var end struct {
		Version int
		Uploads map[string][]fileInfo
	}
	if json.Unmarshal([]byte(req(web, "GET", "/api/state", "", 8, 200)), &end) != nil || end.Version != 8 || len(end.Uploads["TEST"]) != 1 || end.Uploads["TEST"][0].ID != 2 {
		t.Fatal("unexpected version or attachments")
	}

}

func token(priv ed25519.PrivateKey, now int64) string {
	enc := base64.RawURLEncoding.EncodeToString
	b := enc([]byte(`{"alg":"EdDSA","typ":"JWT"}`)) + "." + enc([]byte(fmt.Sprintf(`{"iss":"workbuddy","aud":"pangu-shipping:snapshots","iat":%d,"exp":%d}`, now, now+120)))
	return "Bearer " + b + "." + enc(ed25519.Sign(priv, []byte(b)))
}
func TestAuth(t *testing.T) {
	k, p, _ := ed25519.GenerateKey(nil)
	other, _, _ := ed25519.GenerateKey(nil)
	jwt := token(p, 1000)
	if !verifyClient(jwt, k, 1000) || verifyClient(jwt, other, 1000) || verifyClient(jwt, k, 1120) || verifyClient(jwt, k, 500) || verifyClient(jwt+"A", k, 1000) {
		t.Fatal("JWT constraints")
	}
}

func TestAccountAccess(t *testing.T) {
	routes := (&server{admins: []string{"owner"}}).routes()
	for _, tc := range []struct {
		user, role, method, path string
		want                     int
	}{
		{"", "read", "GET", "/", 403},
		{"employee", "", "GET", "/", 403},
		{"employee", "admin", "GET", "/", 403},
		{"employee", "read", "GET", "/", 200},
		{"owner", "admin", "GET", "/", 200},
		{"employee", "read", "GET", "/api/v1/files", 401},
		{"employee", "write", "GET", "/", 200},
		{"employee", "read", "PUT", "/api/threshold", 403},
		{"employee", "read", "POST", "/api/files", 403},
		{"employee", "read", "DELETE", "/api/review", 403},
	} {
		r := httptest.NewRequest(tc.method, tc.path, nil)
		r.Header.Set("X-Shipping-User", tc.user)
		r.Header.Set("X-Pangu-Role", tc.role)
		r.Header.Set("X-Shipping-Request", "1")
		w := httptest.NewRecorder()
		routes.ServeHTTP(w, r)
		if w.Code != tc.want {
			t.Errorf("%+v got %d", tc, w.Code)
		}
	}
}
