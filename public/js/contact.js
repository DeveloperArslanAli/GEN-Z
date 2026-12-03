(function () {
  var VALID_SERVICE_LINES = {
    RESEARCH: true,
    ACADEMIC_HELP: true,
    ISLAMIC_TEACHING: true,
    GENERAL: true,
  };
  var VALID_REGIONS = {
    EUROPE: true,
    ASIA: true,
    GULF: true,
    OTHER: true,
  };

  document.addEventListener('DOMContentLoaded', function () {
    var form = document.getElementById('contact-form');
    if (!form) {
      return;
    }

    var fields = {
      fullName: document.getElementById('contact-fullName'),
      phone: document.getElementById('contact-phone'),
      email: document.getElementById('contact-email'),
      country: document.getElementById('contact-country'),
      region: document.getElementById('contact-region'),
      serviceLine: document.getElementById('contact-serviceLine'),
      referenceTitle: document.getElementById('contact-referenceTitle'),
      message: document.getElementById('contact-message'),
    };

    var errors = {
      fullName: document.getElementById('contact-fullName-error'),
      phone: document.getElementById('contact-phone-error'),
      email: document.getElementById('contact-email-error'),
      country: document.getElementById('contact-country-error'),
      region: document.getElementById('contact-region-error'),
      serviceLine: document.getElementById('contact-serviceLine-error'),
      referenceTitle: document.getElementById('contact-referenceTitle-error'),
      message: document.getElementById('contact-message-error'),
    };

    var submitBtn = document.getElementById('contact-submit-btn');
    var errorBanner = document.getElementById('contact-error-banner');
    var errorBannerText = document.getElementById('contact-error-text');
    var successPanel = document.getElementById('contact-success-panel');
    var successMessage = document.getElementById('contact-success-message');
    var whatsappLink = document.getElementById('whatsapp-cta-link');

    // Sync query params on client load if SSR values were blank
    var params = new URLSearchParams(window.location.search);
    var qpService = (
      params.get('serviceLine') ||
      params.get('service') ||
      ''
    )
      .trim()
      .toUpperCase();
    if (
      fields.serviceLine &&
      !fields.serviceLine.value &&
      VALID_SERVICE_LINES[qpService]
    ) {
      fields.serviceLine.value = qpService;
    }

    var qpRegion = (params.get('region') || '').trim().toUpperCase();
    if (fields.region && !fields.region.value && VALID_REGIONS[qpRegion]) {
      fields.region.value = qpRegion;
    }

    var qpRef = (
      params.get('referenceTitle') ||
      params.get('ref') ||
      ''
    ).trim();
    if (fields.referenceTitle && !fields.referenceTitle.value && qpRef) {
      fields.referenceTitle.value = qpRef.slice(0, 200);
    }

    function clearErrors() {
      if (errorBanner) {
        errorBanner.hidden = true;
      }
      if (errorBannerText) {
        errorBannerText.textContent = '';
      }
      Object.keys(fields).forEach(function (key) {
        var input = fields[key];
        var err = errors[key];
        if (input) {
          input.removeAttribute('aria-invalid');
        }
        if (err) {
          err.textContent = '';
          err.hidden = true;
        }
      });
    }

    function setFieldError(key, msg) {
      var input = fields[key];
      var err = errors[key];
      if (input) {
        input.setAttribute('aria-invalid', 'true');
      }
      if (err) {
        err.textContent = msg;
        err.hidden = false;
      }
    }

    function showBannerError(msg) {
      if (errorBannerText) {
        errorBannerText.textContent = msg;
      }
      if (errorBanner) {
        errorBanner.hidden = false;
      }
    }

    form.addEventListener('submit', function (event) {
      event.preventDefault();
      clearErrors();
      if (successPanel) {
        successPanel.hidden = true;
      }

      var fullName = fields.fullName ? fields.fullName.value.trim() : '';
      var phone = fields.phone ? fields.phone.value.trim() : '';
      var email = fields.email ? fields.email.value.trim() : '';
      var country = fields.country ? fields.country.value.trim() : '';
      var region = fields.region ? fields.region.value.trim() : '';
      var serviceLine = fields.serviceLine
        ? fields.serviceLine.value.trim()
        : '';
      var referenceTitle = fields.referenceTitle
        ? fields.referenceTitle.value.trim()
        : '';
      var message = fields.message ? fields.message.value.trim() : '';

      var firstInvalid = null;

      function markInvalid(key, msg) {
        setFieldError(key, msg);
        if (!firstInvalid && fields[key]) {
          firstInvalid = fields[key];
        }
      }

      if (fullName.length < 2 || fullName.length > 120) {
        markInvalid('fullName', 'Full name must be between 2 and 120 characters.');
      }

      if (phone.length < 6 || phone.length > 30) {
        markInvalid(
          'phone',
          'Phone or WhatsApp number must be between 6 and 30 characters.',
        );
      }

      if (email && email.length > 160) {
        markInvalid('email', 'Email address must be 160 characters or fewer.');
      } else if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        markInvalid('email', 'Please enter a valid email address.');
      }

      if (country.length < 2 || country.length > 80) {
        markInvalid('country', 'Country must be between 2 and 80 characters.');
      }

      if (region && !VALID_REGIONS[region]) {
        markInvalid('region', 'Please choose a valid region.');
      }

      if (!VALID_SERVICE_LINES[serviceLine]) {
        markInvalid('serviceLine', 'Please select a service line.');
      }

      if (referenceTitle.length > 200) {
        markInvalid(
          'referenceTitle',
          'Reference title must be 200 characters or fewer.',
        );
      }

      if (message.length < 10 || message.length > 2000) {
        markInvalid(
          'message',
          'Inquiry message must be between 10 and 2000 characters.',
        );
      }

      if (firstInvalid) {
        showBannerError('Please correct the highlighted inquiry fields below.');
        firstInvalid.focus();
        return;
      }

      var payload = {
        fullName: fullName,
        phone: phone,
        country: country,
        serviceLine: serviceLine,
        message: message,
      };
      if (email) {
        payload.email = email;
      }
      if (region) {
        payload.region = region;
      }
      if (referenceTitle) {
        payload.referenceTitle = referenceTitle;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
      }

      fetch('/api/public/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
        .then(function (res) {
          return res
            .json()
            .catch(function () {
              return {};
            })
            .then(function (data) {
              return { ok: res.ok, status: res.status, data: data };
            });
        })
        .then(function (result) {
          if (!result.ok) {
            var msg =
              (result.data && result.data.message) ||
              'Unable to submit your inquiry. Please check your entries.';
            if (Array.isArray(msg)) {
              msg = msg.join(' ');
            }
            showBannerError(String(msg));
            return;
          }

          var rawWhatsappUrl = result.data && result.data.whatsappUrl;
          var whatsappUrl =
            typeof rawWhatsappUrl === 'string' &&
            /^https:\/\/wa\.me\/\d+\?text=/i.test(rawWhatsappUrl)
              ? rawWhatsappUrl
              : '';
          var inquiryId =
            result.data && result.data.inquiry && result.data.inquiry.id;

          if (whatsappLink && whatsappUrl) {
            whatsappLink.setAttribute('href', whatsappUrl);
          }
          if (successMessage) {
            successMessage.textContent = inquiryId
              ? 'Your inquiry (Reference ID: ' +
                inquiryId +
                ') has been saved. Continue directly with GENZ on WhatsApp below.'
              : 'Your inquiry has been saved. Continue directly with GENZ on WhatsApp below.';
          }
          if (successPanel) {
            successPanel.hidden = false;
            var prefersReducedMotion =
              typeof window.matchMedia === 'function' &&
              window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            successPanel.scrollIntoView({
              behavior: prefersReducedMotion ? 'auto' : 'smooth',
              block: 'nearest',
            });
          }

          if (whatsappUrl) {
            try {
              window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
            } catch {
              // Popup blockers are handled gracefully via #whatsapp-cta-link.
            }
          }
        })
        .catch(function () {
          showBannerError(
            'A network error occurred while submitting your inquiry. Please try again.',
          );
        })
        .finally(function () {
          if (submitBtn) {
            submitBtn.disabled = false;
          }
        });
    });
  });
})();
