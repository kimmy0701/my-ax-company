// 재검산 도구 — 대조표(입력.md)를 읽어 정해진 식으로 계산하고 계산결과.md 를 씁니다.
// 판단은 하지 않습니다. 판단은 급여위험-판정 담당이 합니다.
// 사용법: node tools/재검산.js runs/2026-12-07-1
const fs = require("fs");
const path = require("path");

const dir = process.argv[2];
if (!dir) { console.error("사용법: node tools/재검산.js runs/<날짜-회차>"); process.exit(1); }

// docs/급여기준.md 맨 위의 기준값을 읽는다 (적용연도, 최저시급, 기준시간, 가산율)
const std = fs.readFileSync(path.join(__dirname, "..", "docs", "급여기준.md"), "utf8");
const pick = (key) => { const m = std.match(new RegExp(key + ":\\s*([0-9.,]+)")); return m ? Number(m[1].replace(/,/g, "")) : null; };
const 적용연도 = pick("적용연도"), 최저시급 = pick("최저시급"), 기준시간 = pick("월기준시간"), 연장가산 = pick("연장가산율");

const src = fs.readFileSync(path.join(dir, "입력.md"), "utf8");
const 귀속월 = (src.match(/귀속월:\s*(\d{4})-(\d{2})/) || []);
const 상여월 = /상여·정산월:\s*예/.test(src);
const n = (s) => (s.trim() === "" ? null : Number(s.replace(/,/g, "").trim()));
const won = (v) => (v === null ? "—" : Math.round(v).toLocaleString("ko-KR"));

const rows = src.split("\n").filter((l) => /^\|\s*\d+\s*\|/.test(l)).map((l) => {
  const c = l.split("|").slice(1, -1).map((x) => x.trim());
  const [일, 역] = c[3].split("/").map(Number);
  return { 줄: c[0], id: c[1], 소정: n(c[2]), 비율: 역 ? 일 / 역 : null, 기본급: n(c[4]), 식대: n(c[5]), 고정연장수당: n(c[6]),
    약정연장: n(c[7]), 실제연장: n(c[8]), 연장수당: n(c[9]), 지급총액: n(c[10]), 전월: n(c[11]) };
});

const out = [];
const now = new Date(); const pad = (x) => String(x).padStart(2, "0");
const 실행시각 = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
out.push(`# 계산결과 — ${dir}`, "", `- 실행시각: ${실행시각}`);
out.push(`- 급여기준 적용연도: ${적용연도} / 귀속연도: ${귀속월[1] || "?"}${String(적용연도) === 귀속월[1] ? "" : "  ⚠ 불일치 (판정 시작 금지, 통제 C4)"}`);
out.push(`- 최저시급 ${won(최저시급)}원, 월기준시간 ${기준시간}, 연장가산율 ${연장가산} / 상여·정산월: ${상여월 ? "예" : "아니오"}`, "");
out.push("| 줄번호 | 직원ID | 환산시급 | 최저임금 | 통상시급 | 연장수당 필요액 | 연장수당 지급액 | 연장 차액 | 지급총액 재계산 | 총액 일치 | 전월 대비 | 계산 불가 사유 |");
out.push("|---|---|---|---|---|---|---|---|---|---|---|---|");
let 합계기재 = 0, 합계재계산 = 0;
for (const r of rows) {
  const 사유 = [];
  if (r.소정 === null) 사유.push("월소정근로시간 없음");
  const 시간 = r.소정 !== null && r.비율 !== null ? r.소정 * r.비율 : null;
  const 환산 = 시간 ? (r.기본급 + r.식대) / 시간 : null;               // 산입: 기본급 + 식대 (매월 지급분)
  const 최저 = 환산 === null ? "—" : 환산 >= 최저시급 ? "충족" : "미달";
  const 통상 = r.소정 ? r.기본급 / (r.소정 * r.비율) : null;            // 통상임금 = 기본급 (실습 가정)
  const 초과시간 = r.약정연장 > 0 ? Math.max(0, r.실제연장 - r.약정연장) : r.실제연장;
  const 필요 = 통상 === null ? null : 통상 * 연장가산 * 초과시간;
  const 고정필요 = 통상 === null || !r.약정연장 ? 0 : 통상 * 연장가산 * r.약정연장;
  if (r.약정연장 > 0 && r.고정연장수당 < 고정필요) 사유.push(`고정연장수당이 약정시간분(${won(고정필요)})보다 적음`);
  const 차액 = 필요 === null ? null : r.연장수당 - Math.round(필요);  // 원 단위 반올림 후 비교
  const 재계산 = r.기본급 + r.식대 + r.고정연장수당 + r.연장수당;
  합계기재 += r.지급총액; 합계재계산 += 재계산;
  const 전월 = r.전월 ? ((r.지급총액 - r.전월) / r.전월 * 100).toFixed(1) + "%" : "전월 없음";
  out.push(`| ${r.줄} | ${r.id} | ${환산 === null ? "—" : won(환산)} | ${최저} | ${통상 === null ? "—" : won(통상)} | ${won(필요)} | ${won(r.연장수당)} | ${차액 === null ? "—" : won(차액)} | ${won(재계산)} | ${재계산 === r.지급총액 ? "일치" : "불일치"} | ${전월} | ${사유.join(", ") || "—"} |`);
}
out.push("", `- 처리 줄 수: ${rows.length}`, `- 지급총액 합계(기재): ${won(합계기재)} / (재계산): ${won(합계재계산)}`);
fs.writeFileSync(path.join(dir, "계산결과.md"), out.join("\n") + "\n");
console.log(`계산결과.md 작성 완료 (${rows.length}줄)`);
