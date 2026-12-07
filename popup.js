// instaQR popup. No special permissions: history and settings live in this
// popup's own localStorage, and the current tab's url comes from activeTab.

const HISTORY_KEY = "instaqr.history";
const CORNERS_KEY = "instaqr.corners";
const HISTORY_MAX = 20;
const PREVIEW_SIZE = 216;   // target css size of the on-screen code
const SIZE_KEY = "instaqr.size";
const SIZES = [256, 512, 1024, 2048];   // selectable pixel sizes of saved / copied images
const DEFAULT_SIZE = 1024;
const FG_KEY = "instaqr.fg";
const BG_KEY = "instaqr.bg";
const TRANSPARENT_KEY = "instaqr.transparent";
const DEFAULT_FG = "#000000";
const DEFAULT_BG = "#ffffff";

const qrInput = document.getElementById("qrInput");
const qrCodeDiv = document.getElementById("qrCode");
const generateButton = document.getElementById("generateButton");
const saveButton = document.getElementById("saveButton");
const copyButton = document.getElementById("copyButton");
const actions = document.getElementById("actions");

let currentText = "";   // text behind the code currently on screen

/* ---------- storage ---------- */

function readHistory() {
    try {
        const list = JSON.parse(localStorage.getItem(HISTORY_KEY));
        return Array.isArray(list) ? list : [];
    } catch (e) {
        return [];
    }
}

function addToHistory(text) {
    const list = readHistory().filter((item) => item.text !== text);
    list.unshift({ text: text, time: Date.now() });
    try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(list.slice(0, HISTORY_MAX)));
    } catch (e) { /* storage full or unavailable: history is a nice-to-have */ }
}

function clearHistory() {
    localStorage.removeItem(HISTORY_KEY);
    renderHistory();
}

function getSize() {
    const size = parseInt(localStorage.getItem(SIZE_KEY), 10);
    return SIZES.indexOf(size) !== -1 ? size : DEFAULT_SIZE;
}

function normalizeHex(value) {
    const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(value).trim());
    if (!m) return null;
    let hex = m[1].toLowerCase();
    if (hex.length === 3) hex = hex.split("").map((c) => c + c).join("");
    return "#" + hex;
}

function getColors() {
    return {
        fg: normalizeHex(localStorage.getItem(FG_KEY)) || DEFAULT_FG,
        bg: normalizeHex(localStorage.getItem(BG_KEY)) || DEFAULT_BG,
        transparent: localStorage.getItem(TRANSPARENT_KEY) === "1"
    };
}

function luminance(hex) {
    const channel = (i) => {
        const v = parseInt(hex.substr(1 + i * 2, 2), 16) / 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2);
}

function getCorners() {
    return localStorage.getItem(CORNERS_KEY) === "sharp" ? "sharp" : "rounded";
}

/* ---------- drawing ---------- */

function makeQR(text) {
    const qr = qrcode(0, "M");
    qr.addData(text);
    qr.make();
    return qr;
}

// Draws the code with every module snapped to whole pixels so it stays crisp.
// `cell` is the (possibly fractional) size of one module in pixels.
function drawQR(qr, cell, margin, rounded, colors) {
    colors = colors || { fg: DEFAULT_FG, bg: DEFAULT_BG, transparent: false };
    const count = qr.getModuleCount();
    const size = Math.round((count + margin * 2) * cell);
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");

    if (colors.transparent) {
        // leave the background see-through
    } else if (rounded) {
        const r = Math.round(size * 0.07);
        ctx.beginPath();
        ctx.moveTo(r, 0);
        ctx.arcTo(size, 0, size, size, r);
        ctx.arcTo(size, size, 0, size, r);
        ctx.arcTo(0, size, 0, 0, r);
        ctx.arcTo(0, 0, size, 0, r);
        ctx.closePath();
        ctx.fillStyle = colors.bg;
        ctx.fill();
    } else {
        ctx.fillStyle = colors.bg;
        ctx.fillRect(0, 0, size, size);
    }

    ctx.fillStyle = colors.fg;
    for (let row = 0; row < count; row++) {
        const y0 = Math.round((row + margin) * cell);
        const y1 = Math.round((row + margin + 1) * cell);
        for (let col = 0; col < count; col++) {
            if (qr.isDark(row, col)) {
                const x0 = Math.round((col + margin) * cell);
                const x1 = Math.round((col + margin + 1) * cell);
                ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
            }
        }
    }
    return canvas;
}

// The saved / copied image: the size chosen in settings, with a proper quiet
// zone. Very dense codes keep at least 3px per module so they still scan.
function exportCanvas(text) {
    const qr = makeQR(text);
    const margin = 4;
    const cell = Math.max(3, getSize() / (qr.getModuleCount() + margin * 2));
    return drawQR(qr, cell, margin, getCorners() === "rounded", getColors());
}

function thumbnail(text) {
    try {
        const qr = makeQR(text);
        return drawQR(qr, 3, 0, false).toDataURL("image/png");
    } catch (e) {
        return "";
    }
}

/* ---------- main actions ---------- */

function showMessage(message) {
    currentText = "";
    qrCodeDiv.innerHTML = "";
    const note = document.createElement("p");
    note.className = "note";
    note.textContent = message;
    qrCodeDiv.appendChild(note);
    actions.hidden = true;
}

// Renders the code on screen. Returns true on success.
function renderQR(text) {
    let qr;
    try {
        qr = makeQR(text);
    } catch (e) {
        showMessage("that's too long for a qr code.");
        return false;
    }

    const count = qr.getModuleCount();
    const dpr = window.devicePixelRatio || 1;
    const cell = Math.max(2, Math.floor(PREVIEW_SIZE / count));
    const colors = getColors();
    const canvas = drawQR(qr, Math.round(cell * dpr), 0, false, colors);
    canvas.style.width = count * cell + "px";
    canvas.style.height = count * cell + "px";

    const card = document.createElement("div");
    card.className = "qr-card " + getCorners() + (colors.transparent ? " checker" : "");
    if (!colors.transparent) card.style.background = colors.bg;
    card.appendChild(canvas);
    qrCodeDiv.innerHTML = "";
    qrCodeDiv.appendChild(card);

    currentText = text;
    actions.hidden = false;
    return true;
}

function flash(button, doneLabel, normalLabel) {
    button.textContent = doneLabel;
    button.classList.add("done");
    setTimeout(() => {
        button.textContent = normalLabel;
        button.classList.remove("done");
    }, 2000);
}

// Function to generate a QR code
function generateQRCode() {
    const inputText = qrInput.value;

    if (inputText.trim() === "") {
        showMessage("please enter text or a url.");
        return;
    }

    if (renderQR(inputText)) {
        addToHistory(inputText);
        flash(generateButton, "generated", "generate");
    }
}

// Function to save the QR code as an image
function saveQRCode() {
    if (!currentText) return;
    const a = document.createElement("a");
    a.href = exportCanvas(currentText).toDataURL("image/png");
    a.download = "qrcode.png";
    a.click();
    addToHistory(currentText);
}

function copyQRCode() {
    if (!currentText) {
        alert("Please generate a QR code first.");
        return;
    }

    exportCanvas(currentText).toBlob((blob) => {
        if (!blob) {
            console.error("Failed to convert canvas to blob.");
            return;
        }
        navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]).then(() => {
            flash(copyButton, "copied!", "copy");
            addToHistory(currentText);
        }).catch((err) => {
            console.error("Failed to copy image: ", err);
        });
    }, "image/png");
}

/* ---------- views: main / history / settings ---------- */

const views = {
    main: document.getElementById("mainView"),
    history: document.getElementById("historyView"),
    settings: document.getElementById("settingsView")
};
const historyToggle = document.getElementById("historyToggle");
const settingsToggle = document.getElementById("settingsToggle");

function showView(name) {
    Object.keys(views).forEach((key) => { views[key].hidden = key !== name; });
    historyToggle.classList.toggle("active", name === "history");
    settingsToggle.classList.toggle("active", name === "settings");
    if (name === "history") renderHistory();
}

function toggleView(name) {
    showView(views[name].hidden ? name : "main");
}

function timeAgo(time) {
    const minutes = Math.floor((Date.now() - time) / 60000);
    if (minutes < 1) return "just now";
    if (minutes < 60) return minutes + " min ago";
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return hours + (hours === 1 ? " hour ago" : " hours ago");
    const days = Math.floor(hours / 24);
    if (days === 1) return "yesterday";
    if (days < 7) return days + " days ago";
    if (days < 14) return "last week";
    return Math.floor(days / 7) + " weeks ago";
}

function renderHistory() {
    const list = document.getElementById("historyList");
    const items = readHistory();
    list.innerHTML = "";
    document.getElementById("clearHistoryLink").hidden = items.length === 0;

    if (items.length === 0) {
        const empty = document.createElement("p");
        empty.className = "empty";
        empty.textContent = "nothing here yet. codes you generate, save or copy show up here.";
        list.appendChild(empty);
        return;
    }

    items.forEach((item) => {
        const row = document.createElement("button");
        row.type = "button";
        row.className = "history-item";
        row.title = item.text;

        const img = document.createElement("img");
        img.alt = "";
        img.src = thumbnail(item.text);

        const text = document.createElement("span");
        text.className = "history-text";
        const title = document.createElement("b");
        title.textContent = item.text;
        const when = document.createElement("small");
        when.textContent = timeAgo(item.time);
        text.append(title, when);

        row.append(img, text);
        row.addEventListener("click", () => {
            qrInput.value = item.text;
            showView("main");
            if (renderQR(item.text)) addToHistory(item.text);
        });
        list.appendChild(row);
    });
}

const CONTRAST_NOTE = document.getElementById("colorNote");

function setColor(key, value) {
    localStorage.setItem(key, value);
    renderCornersSetting();
    refreshPreview();
}

function refreshPreview() {
    if (currentText) renderQR(currentText);
}

function renderColorSettings() {
    const colors = getColors();
    document.getElementById("fgChip").style.background = colors.fg;
    document.getElementById("bgChip").style.background = colors.bg;
    const fgHex = document.getElementById("fgHex");
    const bgHex = document.getElementById("bgHex");
    if (document.activeElement !== fgHex) fgHex.value = colors.fg;
    if (document.activeElement !== bgHex) bgHex.value = colors.bg;
    fgHex.setCustomValidity("");
    const toggle = document.getElementById("transparentToggle");
    toggle.setAttribute("aria-checked", String(colors.transparent));
    document.getElementById("bgRow").classList.toggle("off", colors.transparent);
    bgHex.disabled = colors.transparent;   // also takes it out of the Tab order

    let note = "";
    if (!colors.transparent) {
        const a = luminance(colors.fg), b = luminance(colors.bg);
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        if (ratio < 3) note = "low contrast: may not scan.";
        else if (a > b) note = "light on dark: some scanners can't read it.";
    }
    CONTRAST_NOTE.textContent = note;
    CONTRAST_NOTE.hidden = note === "";
}

function renderCornersSetting() {
    renderColorSettings();
    const corners = getCorners();
    document.querySelectorAll("[data-corners]").forEach((button) => {
        button.setAttribute("aria-pressed", String(button.dataset.corners === corners));
    });
    document.querySelectorAll("[data-size]").forEach((button) => {
        button.setAttribute("aria-pressed", String(Number(button.dataset.size) === getSize()));
    });
    const card = document.querySelector(".qr-card");
    if (card) card.className = "qr-card " + corners + (getColors().transparent ? " checker" : "");
}

/* ---------- start with the current tab ---------- */

const BLANK_TAB = /^(about:blank|chrome:\/\/(newtab|new-tab-page)|chrome-search:\/\/|edge:\/\/newtab|brave:\/\/newtab)/i;

function fillFromCurrentTab() {
    if (!(window.chrome && chrome.tabs && chrome.tabs.query)) return;
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (chrome.runtime && chrome.runtime.lastError) return;
        const url = tabs && tabs[0] && tabs[0].url;
        if (!url || BLANK_TAB.test(url) || qrInput.value) return;
        qrInput.value = url;
        renderQR(url);   // not added to history until you generate, save or copy
    });
}

/* ---------- wire up ---------- */

generateButton.addEventListener("click", generateQRCode);
saveButton.addEventListener("click", saveQRCode);
copyButton.addEventListener("click", copyQRCode);
historyToggle.addEventListener("click", () => toggleView("history"));
settingsToggle.addEventListener("click", () => toggleView("settings"));
document.getElementById("clearHistoryLink").addEventListener("click", clearHistory);
document.getElementById("clearHistoryButton").addEventListener("click", (event) => {
    clearHistory();
    flash(event.currentTarget, "cleared", "clear");
});
document.querySelectorAll("[data-corners]").forEach((button) => {
    button.addEventListener("click", () => {
        localStorage.setItem(CORNERS_KEY, button.dataset.corners);
        renderCornersSetting();
    });
});
["fg", "bg"].forEach((which) => {
    const input = document.getElementById(which + "Hex");
    const key = which === "fg" ? FG_KEY : BG_KEY;
    input.addEventListener("input", () => {
        const hex = normalizeHex(input.value);   // applies as soon as the code is valid
        input.classList.toggle("invalid", !hex && input.value.trim() !== "");
        if (hex) setColor(key, hex);
    });
    input.addEventListener("change", () => {
        input.classList.remove("invalid");
        input.value = "";   // renderColorSettings refills it with the current color
        renderColorSettings();
    });
});
document.getElementById("transparentToggle").addEventListener("click", () => {
    localStorage.setItem(TRANSPARENT_KEY, getColors().transparent ? "0" : "1");
    renderCornersSetting();
    refreshPreview();
});
document.getElementById("resetColors").addEventListener("click", () => {
    [FG_KEY, BG_KEY, TRANSPARENT_KEY].forEach((k) => localStorage.removeItem(k));
    renderCornersSetting();
    refreshPreview();
});
document.querySelectorAll("[data-size]").forEach((button) => {
    button.addEventListener("click", () => {
        localStorage.setItem(SIZE_KEY, button.dataset.size);
        renderCornersSetting();
    });
});

renderCornersSetting();
fillFromCurrentTab();
