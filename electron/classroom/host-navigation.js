document.addEventListener('DOMContentLoaded', () => {
  const nav = document.querySelector('nav[aria-label="功能导航"]');
  const sections = document.querySelectorAll('main > section');
  for (const section of sections) {
    const title = section.querySelector('h2');
    const label = title.textContent;
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.textContent = label;
    title.replaceChildren(toggle);
    const link = document.createElement('a');
    link.href = '#' + section.id;
    link.textContent = label;
    nav.append(link);
    function expand(open) {
      section.classList.toggle('folded', !open);
      toggle.setAttribute('aria-expanded', String(open));
    }
    function markActive() {
      nav.querySelector('[aria-current]')?.removeAttribute('aria-current');
      link.setAttribute('aria-current','location');
    }
    expand(section.id === 'server-connect');
    if (section.id === 'server-connect') markActive();
    toggle.onclick = () => {
      expand(section.classList.contains('folded'));
      markActive();
    };
    link.onclick = event => {
      event.preventDefault();
      expand(true);
      markActive();
      toggle.focus({preventScroll:true});
      section.scrollIntoView({block:'start'});
    };
    section.addEventListener('focusin', markActive);
  }
  nav.hidden = false;
});
