<div align="center">

<img src="assets/icon.png" width="120" alt="nomi">

# nomi

**🦝 클립보드를 _먹어치우는_ 데스크탑 포켓몬.**

🇺🇸 [Read in English](README.md)

</div>

<p align="center">
  <img src="assets/demo.gif" width="480" alt="동작 중인 nomi — 너구리가 바탕화면을 돌아다니며 클립보드를 먹는 모습">
</p>

---

90년대 키홀더에 매달고 다니던 그 액정 펫, 기억나세요? 밥 주고, 이름 지어주고, 어디든 데리고
다녔던 그 조그만 친구들.

`nomi`가 딱 그런 녀석입니다 — 대신 당신의 **데스크탑**에 살면서 화면을 돌아다니고, 딱 한
가지에 굶주려 있어요: **당신이 복사하는 모든 것.**

`Ctrl+C`를 누를 때마다 우리 너구리가 조용히 냠냠 — 텍스트든 이미지든 다 먹어치웁니다. 나중에
우클릭해서 **"무엇을 먹었을까?"** 를 열면, 먹었던 걸 골라 다시 클립보드로 뱉어줘요. 바로 붙여넣기
가능. 아주 귀여운 옷을 입은 **클립보드 히스토리 매니저**인 셈이죠. 🍙

> **이름의 유래** <br>
> 일본의 현관 앞엔 너구리가 앉아 있다. <br>
> nomi는 내 컴퓨터 화면 앞에 앉은 너구리다. <br>
> 이름은 한때 살던 이시카와의 도시, 노미(能美)에서.

## 🎮 이런 걸 해요

- 🚶 **화면을 배회** — 통통 뛰고, 숨쉬고, 눈 깜빡이고. 그냥… 거기 살아요.
- 🪃 **던질 수 있음** — 잡아서 휙 던지면 날아가 벽에 튕기고 데굴데굴 멈춥니다.
- 🍽️ **클립보드를 먹음** — 최근 복사한 30개를 기억. 아무거나 클릭하면 도로 꺼내줘요.
- ✏️ **이름 지어주기** — 펫이니까 당연히 이름을 붙여야죠.

## ▶️ 실행하기

나에게 맞는 길을 고르세요:

### 🟢 A. "그냥 써보고 싶어요" (개발 몰라요)

1. [**Releases**](https://github.com/Gabriel-Hong/nomi/releases) 페이지로 갑니다.
2. `nomi-portable-<버전>.exe` (예: `nomi-portable-0.1.0.exe`) 를 내려받습니다.
3. **더블클릭.** 끝이에요 — 설치할 것도 없어요. 🎉

> 🛡️ Windows가 파란 **"Windows의 PC 보호"** 화면을 띄울 수 있어요 — 앱에 코드 서명이 없어서
> 그런 거예요(악성코드가 아니라 무료 취미 프로젝트라서요). **추가 정보 → 실행**을 누르면 됩니다.

### 🟡 B. "Node.js 있고 소스로 돌려볼래요"

**`run.bat`** 을 더블클릭하세요 — 알아서 준비하고 펫을 띄웁니다.

*(또는 터미널에서:)*

```bash
npm install
npm run gen-icons
npm start
```

### 🔵 C. "개발자예요"

```bash
npm install          # 의존성
npm run gen-icons    # 트레이/앱 아이콘 (최초 1회)
npm start            # 소스에서 실행
npm run dist         # portable .exe 빌드 → dist/
```

> **Windows**(주력)와 **macOS**에서 동작합니다. 레트로 런처에서 캐릭터를 고르면 화면 하단에
> 펫이 나타나요.

## 🕹️ 가지고 노는 법

- **좌클릭 드래그**로 이동. 빠르게 휙 하면 **던지기**.
- 펫(또는 트레이 아이콘)을 **우클릭**하면 메뉴 — 히스토리, 이름 변경, 언어, 종료.
- **🔒 복사한 내용은 내 것 그대로.** nomi가 기억하는 모든 건 **내 컴퓨터에만 저장**되고, 어디에도
  업로드되지 않아요. (저장 위치: Windows `%APPDATA%/nomi`, macOS `~/Library/Application Support/nomi`.)

---

<details>
<summary>🔧 <b>개발자용 — 어떻게 만들어졌나</b></summary>

<br>

`nomi`는 순수 Electron 앱입니다(자바스크립트, 번들러 없이 소스 그대로 실행). 캔버스
스프라이트 렌더링, 캐릭터는 픽셀 그리드 + 팔레트로 구성됩니다.

| 파일 | 역할 |
|---|---|
| `src/main.js` | 투명·항상위 창, 2D 배회 + 던지기 물리, 커서 폴링 클릭통과, IPC 허브, 트레이, 창 관리 |
| `src/preload.js` | 펫 창 contextBridge |
| `src/renderer.js` | 캔버스 스프라이트 렌더 + 배회/숨쉬기/깜빡임/홉/드래그 (스프라이트 무관) |
| `src/sprite-data.js` | 내장 너구리 21×15 픽셀 그리드 + 팔레트 |
| `src/characters.js` | 스프라이트 레지스트리(내장 + 사용자 JSON) + 이름 오버라이드 |
| `src/sprite-render.js` | 스프라이트 → PNG 버퍼(트레이/앱 아이콘) |
| `src/pet-state.js` | 최소 영속: 활성 캐릭터 id, 커스텀 이름, 언어 |
| `src/clipboard-history.js` | 자동 수집(텍스트/이미지) + 복원 + 삭제 + 썸네일 |
| `src/panel.{html,css,js}` + `src/panel-preload.js` | "무엇을 먹었을까?" 히스토리 팝업 |
| `src/prompt.{html,css,js}` + `src/prompt-preload.js` | 이름 변경 프롬프트 창 |
| `src/ctxmenu.{html,css,js}` + `src/ctxmenu-preload.js` | 커스텀 우클릭 메뉴(라인 아이콘) |
| `src/device.{html,css,js}` + `src/device-preload.js` | 레트로 디바이스 런처(캐릭터 선택) |
| `src/i18n.js` | 영어 / 한국어 문자열 |
| `src/menu.js` | 트레이 메뉴 |
| `scripts/gen-icons.js` | 내장 너구리에서 아이콘 PNG 생성 |

**참고**

- `src/pixelize.js`(이미지 → 도트 캐릭터, `jimp` 사용)는 **휴면** 상태로 보존 — 앱 내 임포터는
  비활성이며 추후 재도입 가능.
- **패키징**은 `electron-builder` 사용(`npm run dist` → `dist/`에 portable `.exe`). 릴리스
  바이너리는 `v*` 태그를 푸시하면 GitHub Actions(`.github/workflows/release.yml`)가 자동으로
  빌드합니다. Windows에서 로컬 빌드 시에는 **개발자 모드**를 켜야 할 수 있습니다(툴체인이
  심볼릭 링크를 풀 수 있도록). macOS `.dmg`는 아직 미설정.
- **macOS** 지원은 기반 작업 수준입니다. 클릭통과·드래그·트레이 등에 문제가 있으면 이슈로 알려주세요.
- 프로젝트 폴더명은 여전히 `workmon`(원래 코드네임)이고, 앱 이름은 `nomi`입니다.

</details>

## 라이선스

[MIT](LICENSE) — 마음껏 쓰세요.
