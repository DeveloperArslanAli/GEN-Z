(function () {
  document.addEventListener('DOMContentLoaded', function () {
    // Mobile navbar drawer toggle
    var toggleBtn = document.getElementById('mobile-nav-toggle');
    var drawer = document.getElementById('mobile-nav-drawer');

    if (toggleBtn && drawer) {
      function closeDrawer() {
        drawer.hidden = true;
        toggleBtn.setAttribute('aria-expanded', 'false');
      }

      toggleBtn.addEventListener('click', function () {
        var expanded = toggleBtn.getAttribute('aria-expanded') === 'true';
        if (expanded) {
          closeDrawer();
        } else {
          drawer.hidden = false;
          toggleBtn.setAttribute('aria-expanded', 'true');
        }
      });

      document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && !drawer.hidden) {
          closeDrawer();
          toggleBtn.focus();
        }
      });
    }

    // Logout buttons (desktop + mobile)
    var logoutButtons = document.querySelectorAll('[data-logout-btn]');
    logoutButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        fetch('/api/auth/logout', {
          method: 'POST',
          credentials: 'same-origin',
        })
          .then(function () {
            window.location.href = '/login';
          })
          .catch(function () {
            window.location.href = '/login';
          });
      });
    });

    // Flash alert dismiss buttons
    var dismissButtons = document.querySelectorAll('[data-dismiss-alert]');
    dismissButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var alertEl = btn.closest('.alert');
        if (alertEl) {
          alertEl.hidden = true;
        }
      });
    });

    // Login form progressive enhancement
    var loginForm = document.getElementById('login-form');
    if (loginForm) {
      var emailInput = document.getElementById('login-email');
      var passwordInput = document.getElementById('login-password');
      var nextInput = document.getElementById('login-next');
      var emailError = document.getElementById('login-email-error');
      var passwordError = document.getElementById('login-password-error');
      var banner = document.getElementById('login-error-banner');
      var bannerText = document.getElementById('login-error-text');

      function clearErrors() {
        if (banner) banner.hidden = true;
        if (emailInput) emailInput.removeAttribute('aria-invalid');
        if (passwordInput) passwordInput.removeAttribute('aria-invalid');
        if (emailError) {
          emailError.hidden = true;
          emailError.textContent = '';
        }
        if (passwordError) {
          passwordError.hidden = true;
          passwordError.textContent = '';
        }
      }

      loginForm.addEventListener('submit', function (event) {
        event.preventDefault();
        clearErrors();

        var email = emailInput ? emailInput.value.trim() : '';
        var password = passwordInput ? passwordInput.value : '';
        var hasClientError = false;

        if (!email || email.indexOf('@') === -1) {
          hasClientError = true;
          if (emailInput) emailInput.setAttribute('aria-invalid', 'true');
          if (emailError) {
            emailError.textContent = 'Please enter a valid email address.';
            emailError.hidden = false;
          }
        }

        if (!password) {
          hasClientError = true;
          if (passwordInput) passwordInput.setAttribute('aria-invalid', 'true');
          if (passwordError) {
            passwordError.textContent = 'Password is required.';
            passwordError.hidden = false;
          }
        }

        if (hasClientError) {
          return;
        }

        var payload = {
          email: email,
          password: password,
        };
        if (nextInput && nextInput.value.trim()) {
          payload.next = nextInput.value.trim();
        }

        fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(payload),
        })
          .then(function (res) {
            return res.json().then(function (data) {
              return { ok: res.ok, data: data };
            });
          })
          .then(function (result) {
            if (!result.ok) {
              var msg =
                (result.data && result.data.message) ||
                'Invalid email or password.';
              if (Array.isArray(msg)) msg = msg.join(', ');
              if (banner && bannerText) {
                bannerText.textContent = msg;
                banner.hidden = false;
              }
              return;
            }
            window.location.href = (result.data && result.data.redirectTo) || '/';
          })
          .catch(function () {
            if (banner && bannerText) {
              bannerText.textContent = 'Unable to sign in right now. Please try again.';
              banner.hidden = false;
            }
          });
      });
    }
  });
})();
