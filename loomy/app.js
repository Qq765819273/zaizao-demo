/* LOOMY 重建版交互：滚动进入、表单本地校验（不提交）、年份 */
(function () {
  "use strict";

  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // 滚动进入动画
  var revealTargets = document.querySelectorAll("[data-reveal]");
  if ("IntersectionObserver" in window && !reduceMotion) {
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-in");
          observer.unobserve(entry.target);
        }
      });
    }, { rootMargin: "0px 0px -12% 0px", threshold: 0.12 });

    revealTargets.forEach(function (el, i) {
      el.style.transitionDelay = Math.min(i % 3, 2) * 90 + "ms";
      observer.observe(el);
    });
  } else {
    revealTargets.forEach(function (el) { el.classList.add("is-in"); });
  }

  // 表单：仅本地提示，不做任何网络请求
  var form = document.getElementById("contactForm");
  var hint = document.getElementById("formHint");
  if (form && hint) {
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var name = form.querySelector("#name").value.trim();
      var mail = form.querySelector("#mail").value.trim();
      var brief = form.querySelector("#brief").value.trim();

      if (!name) {
        hint.textContent = "先告诉我们怎么称呼你。";
        form.querySelector("#name").focus();
        return;
      }
      if (mail && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(mail)) {
        hint.textContent = "邮箱格式看起来不太对，再检查一下。";
        form.querySelector("#mail").focus();
        return;
      }
      if (!brief) {
        hint.textContent = "用一两句话说说你想解决的问题就行。";
        form.querySelector("#brief").focus();
        return;
      }
      hint.textContent = "已记录（演示站点不会真的发送）：" + name + "，我们会带着问题来找你。";
      form.reset();
    });
  }

  // 页脚年份
  var year = document.getElementById("year");
  if (year) year.textContent = String(new Date().getFullYear());
})();
