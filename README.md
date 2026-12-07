# Devin

macOS에서 여러 AI 채팅이 띄운 로컬 서버를 프로젝트 이름과 작업 그룹으로 관리한다. 작업 단위로 대표 화면을 열고, 원래 Codex 채팅으로 돌아가거나 선택한 서버만 종료할 수 있다. 데이터는 이 Mac에 저장된다.

## 실행

Apple Command Line Tools, Rust 1.86 이상, Node.js 22.12 이상과 pnpm 12가 필요하다. 저장소에서 실행한다.

```sh
pnpm install
pnpm build:mac
open apps/desktop/src-tauri/target/release/bundle/macos/Devin.app
```

빌드된 Tauri 앱은 Node 런타임과 대시보드를 포함한다. 앱을 열면 로컬 서비스가 시작되고 창을 닫아도 서버 등록을 계속 받는다. 브라우저에서도 `http://127.0.0.1:4780`을 열 수 있다. 브라우저로만 개발하려면 `pnpm dev`를 쓴다. 기본 포트를 변경할 때는 앱과 CLI에 동일한 `DEVIN_PORT`를 지정한다.

오른쪽 위 설정에서 Agentation을 켜면 피드백 도구가 바로 나타난다. 설정을 닫은 뒤 화면 요소를 선택해 메모를 남기고 복사해 AI 채팅에 붙여 넣을 수 있다. 처음에는 꺼져 있고, 변경한 설정은 다음 실행에도 유지된다.

## Codex에서 서버 실행

저장소에서 `pnpm setup:codex`를 한 번 실행하면 `~/.agents/skills/devin-local-servers/SKILL.md`와 `~/.local/bin/devin` 명령이 설치된다. 새 Codex 채팅에서 평소처럼 “샘플 편집기의 웹과 API를 문서 저장 그룹으로 띄워줘”라고 요청할 수 있다. 스킬이 현재 프로젝트에서 원래 서버 명령을 Devin으로 감싸 실행한다. CLI는 해당 채팅 ID와 실제 포트를 연결한다. 터미널에서 직접 쓰려면 `~/.local/bin`이 PATH에 있어야 한다.

```sh
devin run --project "샘플 편집기" --name "웹" --group "문서 저장" \
  --url http://localhost:3001/editor -- pnpm exec vite --port 3001 --strictPort
```

프로젝트 이름을 생략하면 저장소 또는 폴더 이름을 쓴다. API와 워커는 각 저장소에서 같은 `--group`과 `--service`를 붙여 등록하면 된다. 여러 포트를 여는 명령에는 `--port`로 원하는 포트를 지정한다. 이미 떠 있는 서버는 대시보드가 자동으로 찾는다. 처음 실행한 채팅을 확인할 수 없으면 `채팅 미확인`으로 표시한다. 지원하는 런타임과 현재 사용자 소유의 로컬 TCP 리스너가 기본 탐색 대상이다.

수동으로 실행 중인 서버에 이름을 붙일 때는 실제 listener PID와 포트를 사용한다.

```sh
devin list --json
devin register --project "결제" --pid 12345 --port 3001 --name "결제 API" --group "결제 검증" --service
```

그룹 이름·대표 화면·종료 이력은 `~/Library/Application Support/Devin/registry.json`에 저장한다. 같은 포트에서 다른 프로젝트가 실행되면 새 실행으로 구분한다. 직접 등록한 기존 실행에는 당시 채팅을 추정해서 연결하지 않는다.

## 패키지

| 패키지               | 담당                                                                |
| -------------------- | ------------------------------------------------------------------- |
| `apps/desktop`       | Tauri 2 macOS 창, 로컬 서비스 기동, 기본 브라우저·Codex로 링크 전달 |
| `apps/dashboard`     | React, Tailwind CSS, shadcn 스타일 컴포넌트와 Radix Dialog          |
| `packages/daemon`    | 로컬 API, macOS 프로세스 조회, 그룹 저장, 실행 단위 열기·종료       |
| `packages/cli`       | 서버 실행·등록, Codex 스킬 설치                                     |
| `packages/contracts` | API 요청·응답 Zod 스키마와 추론한 TypeScript 타입                   |

## 검증

```sh
pnpm test
pnpm --filter @devin/daemon test:live
pnpm format:check
```

`test:live`는 임시 저장소와 동적 포트에 테스트용 로컬 서버를 띄워 열기와 선택 종료를 확인한다.
