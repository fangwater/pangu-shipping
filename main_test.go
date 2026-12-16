package main

import (
	"crypto/ed25519"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"testing"
	"time"
)

const example = `window.HEADWAY = {"today":"2026-01-01","meta":{},"segs":["test"],"shipments":[{"bl":"TEST","fees":[],"seg":{},"cartage":[],"issues":[],"pack":{"slots":{},"missing":[]}}],"issues":[],"tracking":[],"payments":[],"cartage":[],"contract":[],"fx":[]};`

func TestDataset(t *testing.T) {
	for _, input := range []string{example, "// generated\n" + example, strings.TrimSuffix(strings.TrimPrefix(example, "window.HEADWAY = "), ";")} {
		if _, err := dataset([]byte(input)); err != nil {
			t.Fatal(err)
		}
	}
	for _, input := range []string{"{}", example + "alert(1)", strings.Replace(example, "TEST", "", 1), strings.Replace(example, "2026-01-01", "bad", 1)} {
		if _, err := dataset([]byte(input)); err == nil {
			t.Fatal("unexpected valid document")
		}
	}
}

func TestPostgres(t *testing.T) {
	url := os.Getenv("SHIPPING_TEST_DATABASE")
	if url == "" {
		t.Skip("no disposable database configured")
	}
	db, err := sql.Open("pgx", url)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	var name string
	if err = db.QueryRow("select current_database()").Scan(&name); err != nil || !strings.HasPrefix(name, "pangu_shipping_test_") {
		t.Fatal("requires test database", err)
	}
	if _, err = db.Exec("CREATE TEMP TABLE scope_check(id int); SET search_path TO pg_temp;" + schema); err != nil {
		t.Fatal(err)
	}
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
	raw := strings.TrimSuffix(strings.TrimPrefix(example, "window.HEADWAY = "), ";")
	path := "/api/v1/snapshots/2026-01-01"
	req(private, "GET", "/api/v1/snapshots/current", "", -2, 401)
	req(private, "GET", "/api/v1/snapshots/current", "", -1, 200)
	req(private, "GET", path, "", -1, 404)
	req(private, "PUT", path, "invalid", -1, 400)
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
	req(web, "POST", "/api/import", strings.Replace(example, "2026", "2027", 1), 5, 200)
	var state struct {
		Reviews    map[string]any
		Thresholds map[string]int
	}
	if err = json.Unmarshal([]byte(req(web, "GET", "/api/state", "", 6, 200)), &state); err != nil || state.Reviews["TEST"] == nil || state.Thresholds["r1"] != 5 {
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
