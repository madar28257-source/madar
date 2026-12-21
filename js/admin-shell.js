// القايمة الجانبية + زر ☰ في صفحات الأدمن اللي كانت ناقصاها (الطلاب، التقييمات، إدارة الأدمن)
const side = document.querySelector("aside.sidebar");
if (side && !document.getElementById("mobile-menu-btn")) {
  side.id = "sidebar";
  if (!side.querySelector('a[href="admin-teams.html"]')) {
    side.querySelector('a[href="admin-students.html"]')?.insertAdjacentHTML("afterend",
      '<a href="admin-teams.html"><svg fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle></svg><span>الفرق</span></a>');
  }
  const mk = (tag, props) => Object.assign(document.createElement(tag), props);
  const close = mk("button", { id: "close-sidebar-btn", className: "close-sidebar-btn", textContent: "✖" });
  const ov = mk("div", { id: "sidebar-overlay", className: "sidebar-overlay" });
  const menu = mk("button", { id: "mobile-menu-btn", className: "mobile-menu-btn", textContent: "☰" });
  side.prepend(close);
  side.before(ov);
  document.querySelector(".top-bar")?.prepend(menu);
  const toggle = () => { side.classList.toggle("open"); ov.classList.toggle("active"); };
  [menu, close, ov].forEach((el) => el.addEventListener("click", toggle));
}
