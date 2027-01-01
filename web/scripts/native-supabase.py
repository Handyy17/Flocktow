"""Isolated Windows test stack for machines without a Docker daemon.

Run from web/. No connection strings, credentials or DB locations are accepted
from the caller. Only the downloaded tools are cached between runs.
"""
import argparse
import contextlib
import hashlib
import http.client
import http.server
import os
from pathlib import Path
import re
import secrets
import socket
import subprocess
import tarfile
import tempfile
import threading
import time
import urllib.request
import zipfile

WEB = Path(__file__).resolve().parents[1]
SQL = WEB.parent / "supabase"
TEMP = Path(tempfile.gettempdir())
if (TEMP / "opencode").is_dir():
    TEMP /= "opencode"
CACHE = TEMP / "flocktow-tools-v2"
HOST = "127.0.0.1"
KEY = "sb_publishable_" + secrets.token_urlsafe(24)


def download(name, url, digest):
    file = CACHE / name
    if not file.exists():
        urllib.request.urlretrieve(url, file)
    if hashlib.sha256(file.read_bytes()).hexdigest() != digest:
        raise RuntimeError(f"Unexpected SHA-256: {file}")
    return file


def tools(work):
    CACHE.mkdir(parents=True, exist_ok=True)
    auth = CACHE / "auth-2.200.0.exe"
    if not auth.exists():
        source = download("auth.tar.gz", "https://codeload.github.com/supabase/auth/tar.gz/refs/tags/v2.200.0",
                          "17c4c5795f37bb3ea434826f0cb356c81f686ab09aa18f2c28e68e6c9867458a")
        with tarfile.open(source) as archive:
            archive.extractall(CACHE, filter="data")
        root = CACHE / "auth-2.200.0"
        # Windows has no unix.SO_REUSEPORT. Use the default Go TCP listener
        # for this single process. Auth handlers and migrations stay intact.
        file = root / "cmd/serve_cmd.go"
        code = file.read_text(encoding="utf8")
        start, end = code.index("lc := net.ListenConfig{"), code.index("listener, err := lc.Listen")
        code = code[:start] + "lc := net.ListenConfig{}\n\t" + code[end:]
        file.write_text(code.replace('"syscall"', '').replace('"golang.org/x/sys/unix"', ''), encoding="utf8")
        subprocess.run(["go", "build", "-buildvcs=false", "-ldflags",
                        "-X github.com/supabase/auth/internal/utilities.Version=v2.200.0", "-o", auth, "."],
                       cwd=root, check=True, env=dict(os.environ, CGO_ENABLED="0", GOTOOLCHAIN="auto"))
    rest = download("postgrest.zip", "https://github.com/PostgREST/postgrest/releases/download/v16.8/postgrest-v16.8-windows-x86-64.zip",
                    "e78d098287053bd4cdc81158a96028f45257210a2509e4f47828c22ac648e750")
    with zipfile.ZipFile(rest) as archive:
        archive.extract("postgrest.exe", work)
    tap = download("pgtap.sql.in", "https://raw.githubusercontent.com/theory/pgtap/v1.3.4/sql/pgtap.sql.in",
                   "383ecd73edfd1c7ed5f3b835134ee1fe74e201ee31599346c92ea029b65dcdce")
    return auth, work / "postgrest.exe", tap.read_text(encoding="utf8")


class Gateway(http.server.BaseHTTPRequestHandler):
    """Route local Supabase SDK requests to the two real services."""
    def forward(self):
        if self.headers.get("apikey") != KEY:
            return self.send_error(401)
        prefix, _, path = self.path[1:].partition("/v1/")
        if prefix not in ("auth", "rest") or not path:
            return self.send_error(404)
        # During browser tests only, simulate an unavailable catalog while
        # Auth, RPCs, businesses and the database remain up.
        if (self.command in ("GET", "HEAD") and prefix == "rest" and path.split("?")[0] == "products"
                and self.server.outage_marker and self.server.outage_marker.exists()):
            return self.send_error(503)
        headers = {k: v for k, v in self.headers.items()
                   if k.lower() not in ("host", "connection", "accept-encoding", "apikey")
                   and v != "Bearer " + KEY}
        body = self.rfile.read(int(self.headers.get("Content-Length", "0")))
        port = self.server.server_port + (2 if prefix == "auth" else 3)
        with contextlib.closing(http.client.HTTPConnection(HOST, port, timeout=15)) as upstream:
            upstream.request(self.command, "/" + path, body, headers)
            res = upstream.getresponse()
            # Simulate a lost acknowledgement only after PostgreSQL committed.
            if (self.command == "POST" and prefix == "rest" and path.split("?")[0] in (
                    "rpc/flocktow_create_sale", "rpc/flocktow_import_sales", "rpc/flocktow_import_csv", "rpc/flocktow_undo_import")
                    and 200 <= res.status < 300 and self.server.sale_response_marker and self.server.sale_response_marker.exists()):
                res.read()
                return self.send_error(503)
            self.send_response(res.status)
            for name, value in res.getheaders():
                if name.lower() not in ("connection", "transfer-encoding", "server", "date"):
                    self.send_header(name, value)
            self.end_headers()
            self.wfile.write(res.read())

    do_GET = do_POST = do_PATCH = do_HEAD = do_DELETE = forward

    def log_message(self, *args):
        pass


def start(stack, executable, env, port, work):
    process = subprocess.Popen([executable], cwd=work, env=env, stdout=subprocess.DEVNULL)
    stack.callback(process.wait)
    stack.callback(process.terminate)
    for _ in range(100):
        if process.poll() is not None:
            raise RuntimeError(f"{executable.name} failed to start")
        try:
            with socket.create_connection((HOST, port), timeout=0.2):
                return
        except OSError:
            time.sleep(0.1)
    raise RuntimeError(f"Timeout starting {executable.name}")


def run(task, stack, alternate=False):
    # An interactive instance may contain unsaved user experiments. Never
    # reuse its cluster, executable, or ports for integration tests.
    if alternate and task in ("start", "dev"):
        raise ValueError("Alternate ports are for automated checks only")
    api_port = 54321 if alternate else 55431
    db_port, auth_port, rest_port = range(api_port + 1, api_port + 4)
    api = f"http://{HOST}:{api_port}"
    for port in range(api_port, api_port + 4):
        with socket.socket() as sock:
            sock.bind((HOST, port))
    work = Path(stack.enter_context(tempfile.TemporaryDirectory(prefix="flocktow-", dir=TEMP)))
    auth, rest, tap = tools(work)
    db = work / "pg"
    pw, jwt = secrets.token_hex(24), secrets.token_hex(32)
    password = work / "pw"
    password.write_text(pw, encoding="ascii")
    env = {k: v for k, v in os.environ.items() if not k.startswith(
        ("PG", "GOTRUE", "SUPABASE", "DATABASE_URL", "NEXT_PUBLIC_SUPABASE", "FLOCKTOW_", "API_EXTERNAL_URL"))}
    pg_bin = subprocess.check_output(["pg_config", "--bindir"], text=True).strip()
    env["PATH"] = pg_bin + os.pathsep + env["PATH"]
    subprocess.run(["initdb", "-D", db, "-U", "postgres", "--pwfile", password, "-A", "scram-sha-256",
                    "-E", "UTF8", "--locale=C"], check=True, env=env, stdout=subprocess.DEVNULL)
    subprocess.run(["pg_ctl", "-D", db, "-l", work / "pg.log", "-o", f"-h {HOST} -p {db_port}", "-w", "start"],
                   check=True, env=env, stdout=subprocess.DEVNULL)
    stack.callback(subprocess.run, ["pg_ctl", "-D", db, "-m", "fast", "-w", "stop"], env=env, check=True)

    def sql(text):
        return subprocess.run(["psql", "-XqAt", "-v", "ON_ERROR_STOP=1", "-h", HOST, "-p", str(db_port),
                               "-U", "postgres", "-d", "postgres"], check=True, input=text, encoding="utf8",
                              env=dict(env, PGPASSWORD=pw, PGCLIENTENCODING="UTF8"), stdout=subprocess.PIPE).stdout

    sql(f"""
        create role anon nologin;
        create role authenticated nologin;
        create role authenticator noinherit login password '{pw}';
        grant anon, authenticated to authenticator;
        create role supabase_auth_admin login password '{pw}';
        create schema auth authorization supabase_auth_admin;
        alter role supabase_auth_admin set search_path to auth;
        create schema extensions;
        create extension pgcrypto with schema extensions;
        grant usage on schema auth, extensions to anon, authenticated;
    """)
    uri = f":{pw}@{HOST}:{db_port}/postgres?sslmode=disable"
    auth_env = dict(env, DATABASE_URL="postgres://supabase_auth_admin" + uri, GOTRUE_DB_DRIVER="postgres",
                    GOTRUE_API_HOST=HOST, PORT=str(auth_port), API_EXTERNAL_URL=api + "/auth/v1",
                    GOTRUE_SITE_URL="http://127.0.0.1:3001", GOTRUE_DISABLE_SIGNUP="true",
                    GOTRUE_EXTERNAL_EMAIL_ENABLED="true", GOTRUE_JWT_SECRET=jwt, GOTRUE_JWT_EXP="3600",
                    GOTRUE_JWT_AUD="authenticated", GOTRUE_JWT_DEFAULT_GROUP_NAME="authenticated",
                    GOTRUE_LOG_LEVEL="error")
    subprocess.run([auth, "migrate"], cwd=work, env=auth_env, check=True, stdout=subprocess.DEVNULL)
    for migration in sorted((SQL / "migrations").glob("*.sql")):
        sql(migration.read_text(encoding="utf8"))
    sql((SQL / "seed.sql").read_text(encoding="utf8"))
    sql((SQL / "fixtures/import.sql").read_text(encoding="utf8"))
    sql((SQL / "fixtures/november.sql").read_text(encoding="utf8"))
    if task == "types":
        result = subprocess.run(["node", "node_modules/supabase/dist/supabase.js", "gen", "types", "--schema", "public",
                                 f"--remote=postgresql://postgres@{HOST}:{db_port}/postgres?sslmode=disable"],
                                cwd=WEB, env=dict(env, PGPASSWORD=pw), stdout=subprocess.PIPE)
        if result.returncode or b"flocktow_change_stock" not in result.stdout or b"flocktow_undo_import" not in result.stdout:
            raise RuntimeError("Type generation failed")
        (WEB / "src/lib/supabase/database.types.ts").write_bytes(result.stdout)
        return
    sql("set search_path=extensions,public;\n" + tap.replace("__VERSION__", "1.3").replace("__OS__", "windows"))
    tests = sorted((SQL / "tests").glob("*.sql"))
    if not tests:
        raise RuntimeError("Missing pgTAP tests")
    for test in tests:
        output = sql(test.read_text(encoding="utf8"))
        print(output, flush=True)
        if not re.search(r"^1\.\." + str(len(re.findall(r"^ok \d+", output, re.M))) + "$", output, re.M) or "not ok" in output:
            raise RuntimeError(test.name)
    if task == "db":
        return
    start(stack, auth, auth_env, auth_port, work)
    start(stack, rest, dict(env, PGRST_DB_URI="postgres://authenticator" + uri, PGRST_DB_ANON_ROLE="anon",
                           PGRST_JWT_SECRET=jwt, PGRST_SERVER_HOST=HOST, PGRST_SERVER_PORT=str(rest_port),
                           PGRST_DB_MAX_ROWS="1000", PGRST_LOG_LEVEL="error"), rest_port, work)
    gateway = stack.enter_context(http.server.ThreadingHTTPServer((HOST, api_port), Gateway))
    gateway.outage_marker = work / "catalog-offline" if task == "test" else None
    gateway.sale_response_marker = work / "sale-response-lost" if task == "test" else None
    threading.Thread(target=gateway.serve_forever, daemon=True).start()
    stack.callback(gateway.shutdown)
    app = dict(env, NEXT_PUBLIC_SUPABASE_URL=api, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=KEY,
                NEXT_TELEMETRY_DISABLED="1", FLOCKTOW_MODE="supabase",
                # Never let Next.js load the Cloud key from .env.local here.
                SUPABASE_SECRET_KEY="", FLOCKTOW_APP_URL="")
    if task == "test" and os.environ.get("FLOCKTOW_BUILD_DIR"):
        app["FLOCKTOW_BUILD_DIR"] = os.environ["FLOCKTOW_BUILD_DIR"]
    if gateway.outage_marker:
        app["FLOCKTOW_TEST_OUTAGE_MARKER"] = str(gateway.outage_marker)
        app["FLOCKTOW_TEST_SALE_RESPONSE_MARKER"] = str(gateway.sale_response_marker)
    command = (["node_modules/next/dist/bin/next", task, "-H", HOST, "-p", "3001"] if task in ("start", "dev") else
               ["node_modules/@playwright/test/cli.js", "test", "--config=playwright.supabase.config.ts"])
    raise SystemExit(subprocess.call(["node", *command], cwd=WEB, env=app))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("task", choices=["dev", "start", "test", "db", "types"])
    parser.add_argument("--alternate", action="store_true", help="Use free loopback ports 54321–54324 for tests")
    args = parser.parse_args()
    with contextlib.ExitStack() as cleanup:
        run(args.task, cleanup, args.alternate)
