use std::{
    env,
    io::{Read, Write},
    net::{Ipv4Addr, SocketAddr, TcpStream},
    path::PathBuf,
    process::{Command, Stdio},
    thread,
    time::Duration,
};
use tauri::{Manager, Url, WebviewUrl, WebviewWindowBuilder, webview::NewWindowResponse};

fn is_devin(port: u16) -> Result<bool, String> {
    let address = SocketAddr::from((Ipv4Addr::LOCALHOST, port));
    let mut stream = match TcpStream::connect_timeout(&address, Duration::from_millis(500)) {
        Ok(stream) => stream,
        Err(e) if e.kind() == std::io::ErrorKind::ConnectionRefused => return Ok(false),
        Err(e) => return Err(e.to_string()),
    };
    stream
        .set_read_timeout(Some(Duration::from_secs(2)))
        .map_err(|e| e.to_string())?;
    write!(
        stream,
        "GET /api/health HTTP/1.0\r\nHost: 127.0.0.1:{port}\r\nConnection: close\r\n\r\n"
    )
    .map_err(|e| e.to_string())?;
    let mut response = String::new();
    stream
        .take(8192)
        .read_to_string(&mut response)
        .map_err(|e| e.to_string())?;
    let json = response
        .split_once("\r\n\r\n")
        .and_then(|(_, body)| serde_json::from_str::<serde_json::Value>(body).ok());
    if json.is_some_and(|v| v["app"] == "devin" && v["version"] == 1) {
        Ok(true)
    } else {
        Err(format!("Devin 포트 {port}를 다른 앱이 사용하고 있어요."))
    }
}

fn start_service(port: u16, resources: PathBuf) -> Result<(), String> {
    if is_devin(port)? {
        return Ok(());
    }
    let dir = resources.join("sidecar");
    Command::new(dir.join("node"))
        .arg(dir.join("service.mjs"))
        .current_dir(&dir)
        .env("DEVIN_DIST_DIR", dir.join("dist"))
        .env("DEVIN_PORT", port.to_string())
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|e| format!("로컬 서비스를 시작할 수 없어요. {e}"))?;
    for _ in 0..65 {
        if is_devin(port)? {
            return Ok(());
        }
        thread::sleep(Duration::from_millis(100));
    }
    Err("로컬 서비스가 응답하지 않아요.".into())
}

fn open_link(url: &Url, endpoint: &Url) {
    let run_link = url.origin() == endpoint.origin() && url.path().starts_with("/api/open/");
    let chat_link = url.scheme() == "codex" && url.host_str() == Some("threads");
    if run_link || chat_link {
        let _ = Command::new("/usr/bin/open").arg(url.as_str()).spawn();
    }
}

fn main() {
    let result = tauri::Builder::default()
        .setup(|app| {
            let port = env::var("DEVIN_PORT")
                .unwrap_or_else(|_| "4780".into())
                .parse::<u16>()?;
            if port == 0 {
                return Err("DEVIN_PORT에 유효한 포트를 지정해 주세요.".into());
            }
            let endpoint = Url::parse(&format!("http://127.0.0.1:{port}/"))?;
            let resources = app.path().resource_dir()?;
            start_service(port, resources)?;
            let current = endpoint.clone();
            WebviewWindowBuilder::new(app, "main", WebviewUrl::External(endpoint.clone()))
                .title("Devin")
                .inner_size(1190., 790.)
                .min_inner_size(450., 380.)
                .on_navigation(move |url| {
                    if url.origin() == current.origin()
                        && (url.path() == "/" || url.path() == "/index.html")
                    {
                        return true;
                    }
                    open_link(url, &current);
                    false
                })
                .on_new_window(move |url, _| {
                    open_link(&url, &endpoint);
                    NewWindowResponse::Deny
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!());
    if let Err(error) = result {
        eprintln!("Devin: {error}");
        let _ = Command::new("/usr/bin/osascript")
            .args([
                "-e",
                "on run argv",
                "-e",
                "display alert \"Devin을 열 수 없어요\" message (item 1 of argv)",
                "-e",
                "end run",
                "--",
                &error.to_string(),
            ])
            .status();
        std::process::exit(1);
    }
}
