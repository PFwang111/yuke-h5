import QRCode from "qrcode";

const CJK = '"PingFang SC","Noto Sans CJK SC","Microsoft YaHei",sans-serif';
const MONO = '"SFMono-Regular",Consolas,monospace';

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number | [number, number, number, number], fill?: string, stroke?: string) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
}

function drawCourtLines(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y, w, h);
  ctx.beginPath();
  ctx.moveTo(x + w * 0.12, y);
  ctx.lineTo(x + w * 0.12, y + h);
  ctx.moveTo(x + w * 0.88, y);
  ctx.lineTo(x + w * 0.88, y + h);
  ctx.moveTo(x, y + h * 0.5);
  ctx.lineTo(x + w, y + h * 0.5);
  ctx.moveTo(x, y + h * 0.24);
  ctx.lineTo(x + w, y + h * 0.24);
  ctx.moveTo(x, y + h * 0.76);
  ctx.lineTo(x + w, y + h * 0.76);
  ctx.moveTo(x + w * 0.5, y + h * 0.24);
  ctx.lineTo(x + w * 0.5, y + h * 0.76);
  ctx.stroke();
  ctx.restore();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines = 20) {
  const lines: string[] = [];
  for (const paragraph of (text || "").split("\n")) {
    let line = "";
    for (const char of Array.from(paragraph)) {
      const next = line + char;
      if (ctx.measureText(next).width > maxWidth && line) {
        lines.push(line.trimEnd());
        line = char.trimStart();
      } else line = next;
    }
    if (line) lines.push(line);
  }
  if (lines.length > maxLines) {
    const trimmed = lines.slice(0, maxLines);
    trimmed[maxLines - 1] = trimmed[maxLines - 1].slice(0, -1) + "…";
    return trimmed;
  }
  return lines;
}

async function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("image load failed"));
    img.src = src;
  });
}

async function loadRemoteSafely(url: string) {
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsDataURL(blob);
    });
    return await loadImage(dataUrl);
  } catch {
    return null;
  }
}

function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 24);
  ctx.clip();
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  ctx.restore();
}

async function qrData(text: string) {
  return QRCode.toDataURL(text, { width: 360, margin: 1, errorCorrectionLevel: "M", color: { dark: "#123C37", light: "#FFFFFF" } });
}

export async function createCoachPoster(input: {
  coachName: string;
  wechatId: string;
  venues: Array<{ name: string; shortName: string }>;
  url: string;
}) {
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1680;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#F3F6F5";
  ctx.fillRect(0, 0, 1080, 1680);
  roundRect(ctx, 36, 36, 1008, 1608, 46, "#FFFFFF");

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(36, 36, 1008, 660, [46, 46, 0, 0]);
  ctx.clip();
  ctx.fillStyle = "#0F766E";
  ctx.fillRect(36, 36, 1008, 660);
  drawCourtLines(ctx, 580, -50, 580, 800, "rgba(255,255,255,0.12)");
  ctx.restore();

  ctx.font = `600 25px ${CJK}`;
  const pillW = Math.ceil(ctx.measureText("BADMINTON · 私教约课").width) + 48;
  roundRect(ctx, 96, 96, pillW, 54, 27, "#D5EFEF");
  ctx.fillStyle = "#0B5D56";
  ctx.fillText("BADMINTON · 私教约课", 120, 132);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = `700 84px ${CJK}`;
  ctx.fillText(input.coachName, 96, 276);
  ctx.font = `600 48px ${CJK}`;
  ctx.fillText("把每一拍，练得更明白", 96, 356);
  ctx.fillStyle = "rgba(255,255,255,0.82)";
  ctx.font = `400 30px ${CJK}`;
  ctx.fillText("小班精修  ·  步法学练  ·  课后逐课复盘", 96, 420);

  const venueText = input.venues.slice(0, 2).map((v) => v.shortName).join(" / ") || "羽毛球馆";
  roundRect(ctx, 96, 492, 888, 128, 26, "rgba(255,255,255,0.12)", "rgba(255,255,255,0.24)");
  ctx.fillStyle = "#D5EFEF";
  ctx.font = `500 24px ${CJK}`;
  ctx.fillText("常驻场馆", 128, 540);
  ctx.fillStyle = "#FFFFFF";
  ctx.font = `600 34px ${CJK}`;
  ctx.fillText(venueText, 128, 592);

  ctx.fillStyle = "#121317";
  ctx.font = `700 38px ${CJK}`;
  ctx.fillText("约课只需三步", 96, 782);
  const steps = [
    ["扫码进入", "自动识别专属口令"],
    ["选择时段", "实时查看余位与球馆"],
    ["微信确认", "同步课时与课前提醒"],
  ];
  steps.forEach(([title, sub], i) => {
    const x = 96 + i * 300;
    ctx.fillStyle = "#0F766E";
    ctx.font = `700 26px ${MONO}`;
    ctx.fillText(`0${i + 1}`, x, 848);
    ctx.fillStyle = "#121317";
    ctx.font = `600 32px ${CJK}`;
    ctx.fillText(title, x, 900);
    ctx.fillStyle = "#5C6670";
    ctx.font = `400 23px ${CJK}`;
    ctx.fillText(sub, x, 944);
  });

  ctx.strokeStyle = "#E5EBE9";
  ctx.beginPath();
  ctx.moveTo(96, 1000);
  ctx.lineTo(984, 1000);
  ctx.stroke();

  const qrImg = await loadImage(await qrData(input.url));
  roundRect(ctx, 96, 1054, 420, 420, 32, "#F5F9F8");
  ctx.drawImage(qrImg, 112, 1070, 388, 388);

  ctx.fillStyle = "#0F766E";
  ctx.font = `700 38px ${CJK}`;
  ctx.fillText("微信扫码", 574, 1132);
  ctx.fillText("立即约课", 574, 1186);
  ctx.fillStyle = "#5C6670";
  ctx.font = `400 26px ${CJK}`;
  ctx.fillText("新学员可自助建档", 574, 1260);
  ctx.fillText("熟客输入专属口令", 574, 1302);
  ctx.fillStyle = "#121317";
  ctx.font = `600 26px ${MONO}`;
  ctx.fillText((input.wechatId ? `微信：${input.wechatId}` : "扫码直达专属约课页").slice(0, 26), 574, 1400);

  ctx.fillStyle = "#F1F7F5";
  ctx.fillRect(36, 1518, 1008, 126);
  ctx.fillStyle = "#0F766E";
  ctx.font = `600 26px ${CJK}`;
  ctx.textAlign = "center";
  ctx.fillText("长按保存海报 · 分享给一起练球的朋友", 540, 1594);
  ctx.textAlign = "left";
  return canvas.toDataURL("image/png");
}

export async function createSummaryPoster(input: {
  studentName: string;
  coachName: string;
  wechatId: string;
  date: string;
  startTime: string;
  endTime: string;
  venueName: string;
  tags: string[];
  comment: string;
  nextFocus: string;
  photoUrls: string[];
  url: string;
}) {
  const measure = document.createElement("canvas").getContext("2d")!;
  measure.font = `400 34px ${CJK}`;
  const commentLines = wrapText(measure, input.comment, 840, 10);
  measure.font = `500 30px ${CJK}`;
  const nextLines = wrapText(measure, input.nextFocus || "按教练现场指导继续巩固", 820, 3);
  const loadedPhotos = (await Promise.all(input.photoUrls.slice(0, 2).map(loadRemoteSafely))).filter((i): i is HTMLImageElement => Boolean(i));

  measure.font = `600 26px ${CJK}`;
  const tagPlacements: Array<{ tag: string; x: number; row: number; w: number }> = [];
  let tagRow = 0;
  let tx = 72;
  for (const tag of input.tags.slice(0, 10)) {
    const tw = Math.min(230, measure.measureText(tag).width + 52);
    if (tx + tw > 1000) { tx = 72; tagRow++; }
    tagPlacements.push({ tag, x: tx, row: tagRow, w: tw });
    tx += tw + 16;
  }
  const tagRows = Math.max(1, tagRow + 1);

  // Precompute exact vertical rhythm so card, footer and canvas height always align.
  const sloganH = 84;
  const photoBlockH = loadedPhotos.length ? 36 + (loadedPhotos.length === 1 ? 540 : 430) : 24;
  const cardTop = 380 + sloganH + photoBlockH;
  const afterTagsRel = 48 + 36 + tagRows * 68 + 26;
  const nextBoxRel = afterTagsRel + 46 + commentLines.length * 54 + 30;
  const nextBoxH = nextLines.length * 46 + 86;
  const footerRel = nextBoxRel + nextLines.length * 46 + 130;
  const cardH = footerRel - 24;
  const canvasH = cardTop + footerRel + 330 + 32;

  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = canvasH;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#F3F6F5";
  ctx.fillRect(0, 0, 1080, canvasH);

  ctx.fillStyle = "#0F766E";
  ctx.fillRect(0, 0, 1080, 380);
  drawCourtLines(ctx, 600, -40, 560, 480, "rgba(255,255,255,0.11)");
  ctx.fillStyle = "#D5EFEF";
  ctx.font = `600 24px ${MONO}`;
  ctx.fillText("TRAINING LOG / 课后训练打卡", 72, 90);

  const titleText = `${input.studentName}的训练记录`;
  let titleSize = 62;
  while (titleSize > 40) {
    ctx.font = `700 ${titleSize}px ${CJK}`;
    if (ctx.measureText(titleText).width <= 936) break;
    titleSize -= 2;
  }
  ctx.fillStyle = "#FFFFFF";
  ctx.fillText(titleText, 72, 178);
  ctx.font = `500 34px ${MONO}`;
  ctx.fillText(`${input.date}   ${input.startTime}-${input.endTime}`, 72, 256);
  ctx.fillStyle = "rgba(255,255,255,0.84)";
  ctx.font = `400 28px ${CJK}`;
  ctx.fillText(`${input.venueName}  ·  教练：${input.coachName}`.slice(0, 32), 72, 312);

  let y = 380;
  roundRect(ctx, 36, y, 1008, sloganH, 0, "#FFFFFF");
  ctx.fillStyle = "#0F766E";
  ctx.font = `600 26px ${CJK}`;
  ctx.fillText("专注当下每一拍，进步看得见", 72, y + 53);
  y += sloganH;

  if (loadedPhotos.length) {
    const py = 380 + sloganH + 36;
    if (loadedPhotos.length === 1) {
      drawCover(ctx, loadedPhotos[0], 60, py, 960, 500);
    } else {
      drawCover(ctx, loadedPhotos[0], 60, py, 465, 390);
      drawCover(ctx, loadedPhotos[1], 555, py, 465, 390);
    }
  }

  y = cardTop;
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(36, cardTop, 1008, cardH);
  y += 48;
  ctx.fillStyle = "#737A80";
  ctx.font = `600 24px ${CJK}`;
  ctx.fillText("本次训练标签", 72, y);
  y += 36;
  ctx.font = `600 26px ${CJK}`;
  for (const t of tagPlacements) {
    roundRect(ctx, t.x, y + t.row * 68, t.w, 50, 25, t.row % 2 === 0 ? "#D5EFEF" : "#E7F6F2");
    ctx.fillStyle = "#0B5D56";
    ctx.fillText(t.tag, t.x + 26, y + t.row * 68 + 35);
  }
  y += tagRows * 68 + 26;

  ctx.fillStyle = "#737A80";
  ctx.font = `600 24px ${CJK}`;
  ctx.fillText("教练点评", 72, y);
  y += 46;
  ctx.fillStyle = "#1C2422";
  ctx.font = `400 34px ${CJK}`;
  commentLines.forEach((line) => { ctx.fillText(line, 72, y); y += 54; });
  y += 30;

  roundRect(ctx, 72, y, 936, nextBoxH, 24, "#F0F8F5");
  ctx.fillStyle = "#0F766E";
  ctx.font = `600 25px ${CJK}`;
  ctx.fillText("下次课练习重点", 102, y + 44);
  ctx.fillStyle = "#183B35";
  ctx.font = `500 30px ${CJK}`;
  nextLines.forEach((line, i) => ctx.fillText(line, 102, y + 94 + i * 46));
  y = cardTop + footerRel;

  roundRect(ctx, 36, y, 1008, 330, [0, 0, 40, 40], "#E8F3F0");
  const qrImg = await loadImage(await qrData(input.url));
  roundRect(ctx, 72, y + 48, 236, 236, 24, "#FFFFFF");
  ctx.drawImage(qrImg, 80, y + 56, 220, 220);
  ctx.fillStyle = "#0B5D56";
  ctx.font = `700 36px ${CJK}`;
  ctx.fillText("跟着教练系统练球", 346, y + 112);
  ctx.fillStyle = "#405550";
  ctx.font = `400 28px ${MONO}`;
  ctx.fillText(`教练微信：${input.wechatId}`.slice(0, 28), 346, y + 170);
  ctx.fillStyle = "#0F766E";
  ctx.font = `600 27px ${CJK}`;
  ctx.fillText("扫码约课 · 记录每一节成长", 346, y + 232);

  return canvas.toDataURL("image/jpeg", 0.93);
}
