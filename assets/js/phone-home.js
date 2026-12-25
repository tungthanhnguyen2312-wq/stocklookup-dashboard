/* Trang Tổng quan trên điện thoại: thu gọn khối dài và thêm hàng nút nhảy tới từng mục. Máy tính không đổi. */
(function () {
  "use strict";
  var phone = window.matchMedia("(max-width: 640px)");
  var main = document.querySelector("main.investor-home");
  if (!main) return;
  var LONG = 900;
  var opened = new WeakSet();
  var bar = null;

  function sections() {
    return Array.prototype.filter.call(main.querySelectorAll("section"), function (el) {
      return !(el.parentElement && el.parentElement.closest("main section"));
    });
  }

  function open(section, on) {
    if (on) opened.add(section); else opened.delete(section);
    section.classList.toggle("phone-clamp", !on);
    var button = section.querySelector(":scope > .phone-more");
    if (button) {
      button.setAttribute("aria-expanded", String(on));
      button.textContent = on ? "Thu gọn" : "Xem đầy đủ";
    }
    if (!on && section.getBoundingClientRect().top < 0) section.scrollIntoView();
  }

  function clamp(section) {
    if (section.querySelector(":scope > .phone-more") || section.scrollHeight <= LONG) return;
    var button = document.createElement("button");
    button.type = "button";
    button.className = "phone-more";
    button.addEventListener("click", function () { open(section, section.classList.contains("phone-clamp")); });
    section.appendChild(button);
    open(section, false);
  }

  // Nội dung bị che vẫn nhận được tiêu điểm bàn phím và liên kết #; khi đó mở khối ra.
  function reveal(target) {
    var section = target && target.closest && target.closest(".phone-clamp");
    if (section && !target.classList.contains("phone-more")) open(section, true);
  }

  var SHORT = {
    "private-owner-holdings-heading": "Danh mục",
    "home-sectors-heading": "Ngành",
    "cs-tech-pulse-heading": "Kỹ thuật",
    "cs-sector-rot-heading": "Dẫn dắt ngành",
    "cs-strategy-heading": "Chiến lược",
    "cs-macro-regime-heading": "Vĩ mô",
    "vc-coverage-heading": "Định giá",
    "home-opportunities-heading": "Trạng thái mã",
    "home-risks-heading": "Rủi ro"
  };

  function label(section) {
    var short = SHORT[section.getAttribute("aria-labelledby")];
    if (short) return short;
    var heading = section.querySelector("h2, h3");
    var text = (section.getAttribute("aria-label") || (heading && heading.textContent) || "").replace(/\([^)]*\)/g, "").trim();
    return text.length > 28 ? text.slice(0, 27).trim() + "…" : text;
  }

  function jumpBar(list) {
    var items = list.filter(function (el) { return el.offsetHeight > 0 && label(el); });
    // Danh mục nắm giữ (chỉ có ở bản riêng) đứng đầu vì được mở nhiều nhất.
    items.sort(function (a, b) { return (label(b) === "Danh mục") - (label(a) === "Danh mục"); });
    var key = items.map(label).join("|");
    if (bar && bar.dataset.key === key) return;
    if (bar) bar.remove();
    bar = document.createElement("nav");
    bar.className = "phone-jump";
    bar.dataset.key = key;
    bar.setAttribute("aria-label", "Tới nhanh mục");
    items.forEach(function (section) {
      var button = document.createElement("button");
      button.type = "button";
      button.textContent = label(section);
      button.addEventListener("click", function () { section.scrollIntoView({ block: "start" }); });
      bar.appendChild(button);
    });
    var head = main.querySelector(".page-head");
    main.insertBefore(bar, head ? head.nextSibling : main.firstChild);
  }

  function clear() {
    if (bar) { bar.remove(); bar = null; }
    main.querySelectorAll(".phone-more").forEach(function (el) { el.remove(); });
    main.querySelectorAll(".phone-clamp").forEach(function (el) { el.classList.remove("phone-clamp"); });
  }

  var queued = 0;
  function update() {
    queued = 0;
    if (!phone.matches) return clear();
    var list = sections();
    list.forEach(function (section) { if (section.offsetHeight && !opened.has(section)) clamp(section); });
    jumpBar(list);
  }
  function schedule() { if (!queued) queued = window.setTimeout(update, 250); }

  // Nhiều khối được dựng sau khi tải dữ liệu, nên theo dõi thay đổi nội dung.
  new MutationObserver(schedule).observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
  phone.addEventListener("change", schedule);
  main.addEventListener("focusin", function (event) { reveal(event.target); });
  function hash() {
    var id = decodeURIComponent(window.location.hash.slice(1));
    var target = id && document.getElementById(id);
    if (target) { reveal(target); target.scrollIntoView(); }
  }
  window.addEventListener("hashchange", hash);
  schedule();
})();
