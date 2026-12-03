(function () {
  function revealElement(el) {
    if (!el.classList.contains('is-visible')) {
      el.classList.add('is-visible');
    }
  }

  function initScrollReveal() {
    var revealNodes = Array.prototype.slice.call(
      document.querySelectorAll('[data-reveal]'),
    );
    if (revealNodes.length === 0) {
      return;
    }

    var prefersReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || typeof IntersectionObserver === 'undefined') {
      revealNodes.forEach(revealElement);
      return;
    }

    function revealVisibleOrPassed() {
      var thresholdY = window.innerHeight * 0.98;
      revealNodes.forEach(function (node) {
        if (node.classList.contains('is-visible')) {
          return;
        }
        var rect = node.getBoundingClientRect();
        if (rect.top < thresholdY) {
          revealElement(node);
        }
      });
    }

    revealVisibleOrPassed();

    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            revealElement(entry.target);
            observer.unobserve(entry.target);
          }
        });
      },
      {
        threshold: 0.12,
        rootMargin: '0px 0px -32px 0px',
      },
    );

    revealNodes.forEach(function (node) {
      if (!node.classList.contains('is-visible')) {
        observer.observe(node);
      }
    });

    var scrollRaf = null;
    window.addEventListener(
      'scroll',
      function () {
        if (scrollRaf !== null) {
          return;
        }
        scrollRaf = window.requestAnimationFrame(function () {
          scrollRaf = null;
          revealVisibleOrPassed();
        });
      },
      { passive: true },
    );

    window.setTimeout(function () {
      revealVisibleOrPassed();
    }, 1200);
  }

  function initRegionTabs() {
    var tablist = document.querySelector('[role="tablist"]');
    if (!tablist) {
      return;
    }

    var tabs = Array.prototype.slice.call(
      tablist.querySelectorAll('[role="tab"][data-region-tab]'),
    );
    var panels = Array.prototype.slice.call(
      document.querySelectorAll('[role="tabpanel"][data-region-panel]'),
    );

    if (tabs.length === 0 || panels.length === 0) {
      return;
    }

    function activateRegion(region, updateUrl) {
      tabs.forEach(function (tab) {
        var isMatch = tab.getAttribute('data-region-tab') === region;
        tab.setAttribute('aria-selected', isMatch ? 'true' : 'false');
        tab.classList.toggle('tab--active', isMatch);
        tab.setAttribute('tabindex', isMatch ? '0' : '-1');
      });

      panels.forEach(function (panel) {
        var isMatch = panel.getAttribute('data-region-panel') === region;
        panel.hidden = !isMatch;
      });

      if (updateUrl && typeof window.history.replaceState === 'function') {
        var url = new URL(window.location.href);
        url.searchParams.set('region', region);
        window.history.replaceState({}, '', url.toString());
      }
    }

    tabs.forEach(function (tab, index) {
      tab.addEventListener('click', function () {
        var region = tab.getAttribute('data-region-tab');
        if (region) {
          activateRegion(region, true);
        }
      });

      tab.addEventListener('keydown', function (event) {
        var targetIndex = null;
        if (event.key === 'ArrowRight') {
          targetIndex = (index + 1) % tabs.length;
        } else if (event.key === 'ArrowLeft') {
          targetIndex = (index - 1 + tabs.length) % tabs.length;
        } else if (event.key === 'Home') {
          targetIndex = 0;
        } else if (event.key === 'End') {
          targetIndex = tabs.length - 1;
        }

        if (targetIndex !== null) {
          event.preventDefault();
          var targetTab = tabs[targetIndex];
          var region = targetTab.getAttribute('data-region-tab');
          if (region) {
            activateRegion(region, true);
            targetTab.focus();
          }
        }
      });
    });
  }

  document.addEventListener('DOMContentLoaded', function () {
    initScrollReveal();
    initRegionTabs();
  });
})();
