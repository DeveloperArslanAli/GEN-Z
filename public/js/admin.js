(function () {
  'use strict';

  function splitCsv(value) {
    return String(value || '')
      .split(',')
      .map(function (s) {
        return s.trim();
      })
      .filter(Boolean);
  }

  function showToast(message, isError) {
    var toast = document.getElementById('admin-toast');
    if (!toast) return;
    toast.textContent = message;
    toast.className = 'admin-toast ' + (isError ? 'admin-toast--error' : 'admin-toast--success');
    toast.hidden = false;
    window.clearTimeout(showToast._timer);
    showToast._timer = window.setTimeout(function () {
      toast.hidden = true;
    }, 3500);
  }

  async function apiJson(method, url, body) {
    var options = {
      method: method,
      credentials: 'same-origin',
      headers: {},
    };
    if (body !== undefined) {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    var res = await fetch(url, options);
    var data = null;
    try {
      data = await res.json();
    } catch (_) {
      data = null;
    }
    if (!res.ok) {
      var msg = (data && data.message) || 'Request failed (' + res.status + ')';
      if (Array.isArray(msg)) msg = msg.join(', ');
      throw new Error(msg);
    }
    return data;
  }

  function openModal(id) {
    var modal = document.getElementById(id);
    if (modal) modal.hidden = false;
  }

  function closeModal(id) {
    var modal = document.getElementById(id);
    if (modal) modal.hidden = true;
  }

  function activateTab(tabName) {
    var buttons = document.querySelectorAll('[data-admin-tab]');
    var panels = document.querySelectorAll('.admin-panel');
    buttons.forEach(function (btn) {
      var isTarget = btn.getAttribute('data-admin-tab') === tabName;
      btn.classList.toggle('is-active', isTarget);
      btn.setAttribute('aria-selected', isTarget ? 'true' : 'false');
    });
    panels.forEach(function (panel) {
      panel.hidden = panel.id !== 'tab-' + tabName;
    });
  }

  function createCell(text) {
    var td = document.createElement('td');
    td.textContent = text == null ? '' : String(text);
    return td;
  }

  document.addEventListener('DOMContentLoaded', function () {
    // Tab switching
    document.querySelectorAll('[data-admin-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        activateTab(btn.getAttribute('data-admin-tab'));
      });
    });

    // Modal open/close triggers
    document.querySelectorAll('[data-open-modal]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var modalId = btn.getAttribute('data-open-modal');
        var modal = document.getElementById(modalId);
        if (modal) {
          var form = modal.querySelector('form');
          if (form) {
            form.reset();
            var idInput = form.querySelector('input[name="id"]');
            if (idInput) idInput.value = '';
          }
          openModal(modalId);
        }
      });
    });

    document.querySelectorAll('[data-close-modal]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        closeModal(btn.getAttribute('data-close-modal'));
      });
    });

    document.querySelectorAll('.modal-backdrop').forEach(function (backdrop) {
      backdrop.addEventListener('click', function (event) {
        if (event.target === backdrop) {
          backdrop.hidden = true;
        }
      });
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        document.querySelectorAll('.modal-backdrop').forEach(function (m) {
          m.hidden = true;
        });
      }
    });

    // ── Project Media Upload ──
    var uploadForm = document.getElementById('form-upload-media');
    if (uploadForm) {
      uploadForm.addEventListener('submit', async function (event) {
        event.preventDefault();
        var projectId = uploadForm.querySelector('[name="projectId"]').value;
        var fileInput = uploadForm.querySelector('[name="file"]');
        var captionInput = uploadForm.querySelector('[name="caption"]');
        if (!projectId || !fileInput.files || !fileInput.files[0]) {
          showToast('Please select a project and a media file.', true);
          return;
        }
        var fd = new FormData();
        fd.append('file', fileInput.files[0]);
        if (captionInput && captionInput.value.trim()) {
          fd.append('caption', captionInput.value.trim());
        }
        try {
          var res = await fetch('/api/admin/projects/' + encodeURIComponent(projectId) + '/media', {
            method: 'POST',
            credentials: 'same-origin',
            body: fd,
          });
          var data = await res.json();
          if (!res.ok) {
            var msg = (data && data.message) || 'Upload failed.';
            if (Array.isArray(msg)) msg = msg.join(', ');
            throw new Error(msg);
          }
          showToast('Media uploaded successfully.', false);
          window.setTimeout(function () {
            window.location.reload();
          }, 500);
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }

    // Delete media
    document.querySelectorAll('[data-delete-media]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var projectId = btn.getAttribute('data-project-id');
        var mediaId = btn.getAttribute('data-media-id');
        try {
          await apiJson(
            'DELETE',
            '/api/admin/projects/' + encodeURIComponent(projectId) + '/media/' + encodeURIComponent(mediaId),
          );
          showToast('Media removed.', false);
          window.setTimeout(function () {
            window.location.reload();
          }, 400);
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });

    // ── Project Create/Edit/Delete ──
    var projectForm = document.getElementById('form-project');
    if (projectForm) {
      projectForm.addEventListener('submit', async function (event) {
        event.preventDefault();
        var fd = new FormData(projectForm);
        var id = String(fd.get('id') || '').trim();
        var payload = {
          title: String(fd.get('title') || '').trim(),
          slug: String(fd.get('slug') || '').trim(),
          tier: String(fd.get('tier') || 'SEMESTER_PROJECT'),
          domain: String(fd.get('domain') || '').trim(),
          techStack: splitCsv(fd.get('techStack')),
          summary: String(fd.get('summary') || '').trim(),
          deliverables: String(fd.get('deliverables') || '').trim(),
          isPublished: projectForm.querySelector('[name="isPublished"]').checked,
        };
        try {
          if (id) {
            await apiJson('PATCH', '/api/admin/projects/' + encodeURIComponent(id), payload);
            showToast('Project updated.', false);
          } else {
            await apiJson('POST', '/api/admin/projects', payload);
            showToast('Project created.', false);
          }
          closeModal('modal-create-project');
          window.setTimeout(function () {
            window.location.reload();
          }, 500);
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }

    document.querySelectorAll('[data-edit-project]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!projectForm) return;
        projectForm.querySelector('[name="id"]').value = btn.getAttribute('data-id') || '';
        projectForm.querySelector('[name="title"]').value = btn.getAttribute('data-title') || '';
        projectForm.querySelector('[name="slug"]').value = btn.getAttribute('data-slug') || '';
        projectForm.querySelector('[name="tier"]').value = btn.getAttribute('data-tier') || 'SEMESTER_PROJECT';
        projectForm.querySelector('[name="domain"]').value = btn.getAttribute('data-domain') || '';
        projectForm.querySelector('[name="techStack"]').value = btn.getAttribute('data-tech-stack') || '';
        projectForm.querySelector('[name="summary"]').value = btn.getAttribute('data-summary') || '';
        projectForm.querySelector('[name="deliverables"]').value = btn.getAttribute('data-deliverables') || '';
        projectForm.querySelector('[name="isPublished"]').checked = btn.getAttribute('data-published') === 'true';
        openModal('modal-create-project');
      });
    });

    document.querySelectorAll('[data-delete-project]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var id = btn.getAttribute('data-id');
        try {
          await apiJson('DELETE', '/api/admin/projects/' + encodeURIComponent(id));
          showToast('Project deleted.', false);
          var row = document.querySelector('tr[data-project-id="' + id + '"]');
          if (row) row.remove();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });

    // ── Research Create/Edit/Delete ──
    var researchForm = document.getElementById('form-research');
    if (researchForm) {
      researchForm.addEventListener('submit', async function (event) {
        event.preventDefault();
        var fd = new FormData(researchForm);
        var id = String(fd.get('id') || '').trim();
        var payload = {
          title: String(fd.get('title') || '').trim(),
          slug: String(fd.get('slug') || '').trim(),
          category: String(fd.get('category') || '').trim(),
          authors: String(fd.get('authors') || '').trim(),
          abstract: String(fd.get('abstract') || '').trim(),
          publishedDate: String(fd.get('publishedDate') || '').trim(),
          externalLinks: [
            {
              label: String(fd.get('linkLabel') || '').trim(),
              url: String(fd.get('linkUrl') || '').trim(),
            },
          ],
          isPublished: researchForm.querySelector('[name="isPublished"]').checked,
        };
        try {
          if (id) {
            await apiJson('PATCH', '/api/admin/research/' + encodeURIComponent(id), payload);
            showToast('Research article updated.', false);
          } else {
            await apiJson('POST', '/api/admin/research', payload);
            showToast('Research article created.', false);
          }
          closeModal('modal-create-research');
          window.setTimeout(function () {
            window.location.reload();
          }, 500);
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }

    document.querySelectorAll('[data-edit-research]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!researchForm) return;
        researchForm.querySelector('[name="id"]').value = btn.getAttribute('data-id') || '';
        researchForm.querySelector('[name="title"]').value = btn.getAttribute('data-title') || '';
        researchForm.querySelector('[name="slug"]').value = btn.getAttribute('data-slug') || '';
        researchForm.querySelector('[name="category"]').value = btn.getAttribute('data-category') || '';
        researchForm.querySelector('[name="authors"]').value = btn.getAttribute('data-authors') || '';
        researchForm.querySelector('[name="abstract"]').value = btn.getAttribute('data-abstract') || '';
        researchForm.querySelector('[name="publishedDate"]').value = btn.getAttribute('data-published-date') || '';
        try {
          var links = JSON.parse(btn.getAttribute('data-external-links') || '[]');
          var first = Array.isArray(links) && links[0] ? links[0] : { label: '', url: '' };
          researchForm.querySelector('[name="linkLabel"]').value = first.label || '';
          researchForm.querySelector('[name="linkUrl"]').value = first.url || '';
        } catch (_) {
          researchForm.querySelector('[name="linkLabel"]').value = '';
          researchForm.querySelector('[name="linkUrl"]').value = '';
        }
        researchForm.querySelector('[name="isPublished"]').checked = btn.getAttribute('data-published') === 'true';
        openModal('modal-create-research');
      });
    });

    document.querySelectorAll('[data-delete-research]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var id = btn.getAttribute('data-id');
        try {
          await apiJson('DELETE', '/api/admin/research/' + encodeURIComponent(id));
          showToast('Research article deleted.', false);
          var row = document.querySelector('tr[data-research-id="' + id + '"]');
          if (row) row.remove();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });

    // ── Islamic Programs Create/Edit ──
    var islamicForm = document.getElementById('form-islamic');
    if (islamicForm) {
      islamicForm.addEventListener('submit', async function (event) {
        event.preventDefault();
        var fd = new FormData(islamicForm);
        var id = String(fd.get('id') || '').trim();
        var payload = {
          title: String(fd.get('title') || '').trim(),
          slug: String(fd.get('slug') || '').trim(),
          region: String(fd.get('region') || 'EUROPE'),
          timezoneWindow: String(fd.get('timezoneWindow') || '').trim(),
          ageGroup: String(fd.get('ageGroup') || '').trim(),
          languages: splitCsv(fd.get('languages')),
          curriculumSummary: String(fd.get('curriculumSummary') || '').trim(),
          trialCtaLabel: String(fd.get('trialCtaLabel') || 'Book Free Trial').trim(),
          isPublished: islamicForm.querySelector('[name="isPublished"]').checked,
        };
        try {
          if (id) {
            await apiJson('PATCH', '/api/admin/islamic-programs/' + encodeURIComponent(id), payload);
            showToast('Islamic program updated.', false);
          } else {
            await apiJson('POST', '/api/admin/islamic-programs', payload);
            showToast('Islamic program created.', false);
          }
          closeModal('modal-create-islamic');
          window.setTimeout(function () {
            window.location.reload();
          }, 500);
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }

    document.querySelectorAll('[data-edit-program]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!islamicForm) return;
        islamicForm.querySelector('[name="id"]').value = btn.getAttribute('data-id') || '';
        islamicForm.querySelector('[name="title"]').value = btn.getAttribute('data-title') || '';
        islamicForm.querySelector('[name="slug"]').value = btn.getAttribute('data-slug') || '';
        islamicForm.querySelector('[name="region"]').value = btn.getAttribute('data-region') || 'EUROPE';
        islamicForm.querySelector('[name="timezoneWindow"]').value = btn.getAttribute('data-timezone-window') || '';
        islamicForm.querySelector('[name="ageGroup"]').value = btn.getAttribute('data-age-group') || '';
        islamicForm.querySelector('[name="languages"]').value = btn.getAttribute('data-languages') || '';
        islamicForm.querySelector('[name="curriculumSummary"]').value = btn.getAttribute('data-curriculum-summary') || '';
        islamicForm.querySelector('[name="trialCtaLabel"]').value = btn.getAttribute('data-trial-cta-label') || 'Book Free Trial';
        islamicForm.querySelector('[name="isPublished"]').checked = btn.getAttribute('data-published') === 'true';
        openModal('modal-create-islamic');
      });
    });

    // ── Tutors Create & Toggle ──
    var tutorForm = document.getElementById('form-tutor');
    if (tutorForm) {
      tutorForm.addEventListener('submit', async function (event) {
        event.preventDefault();
        var fd = new FormData(tutorForm);
        var payload = {
          fullName: String(fd.get('fullName') || '').trim(),
          email: String(fd.get('email') || '').trim(),
          password: String(fd.get('password') || ''),
          timezone: String(fd.get('timezone') || '').trim(),
          specialization: String(fd.get('specialization') || '').trim(),
          languages: splitCsv(fd.get('languages')),
          bio: String(fd.get('bio') || '').trim(),
        };
        try {
          await apiJson('POST', '/api/admin/tutors', payload);
          showToast('Tutor created.', false);
          closeModal('modal-create-tutor');
          window.setTimeout(function () {
            window.location.reload();
          }, 500);
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }

    document.querySelectorAll('[data-toggle-tutor]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var id = btn.getAttribute('data-id');
        var isActive = btn.getAttribute('data-active') === 'true';
        try {
          await apiJson('PATCH', '/api/admin/tutors/' + encodeURIComponent(id), { isActive: !isActive });
          showToast('Tutor status updated.', false);
          window.setTimeout(function () {
            window.location.reload();
          }, 400);
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });

    // ── Students Create/Edit ──
    var studentForm = document.getElementById('form-student');
    if (studentForm) {
      studentForm.addEventListener('submit', async function (event) {
        event.preventDefault();
        var fd = new FormData(studentForm);
        var id = String(fd.get('id') || '').trim();
        var email = String(fd.get('email') || '').trim();
        var guardian = String(fd.get('guardianContact') || '').trim();
        var payload = {
          fullName: String(fd.get('fullName') || '').trim(),
          country: String(fd.get('country') || '').trim(),
          region: String(fd.get('region') || 'EUROPE'),
          timezone: String(fd.get('timezone') || '').trim(),
          programTrack: String(fd.get('programTrack') || '').trim(),
          isActive: studentForm.querySelector('[name="isActive"]').checked,
        };
        if (email) payload.email = email;
        if (guardian) payload.guardianContact = guardian;
        try {
          if (id) {
            await apiJson('PATCH', '/api/admin/students/' + encodeURIComponent(id), payload);
            showToast('Student updated.', false);
          } else {
            await apiJson('POST', '/api/admin/students', payload);
            showToast('Student created.', false);
          }
          closeModal('modal-create-student');
          window.setTimeout(function () {
            window.location.reload();
          }, 500);
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }

    document.querySelectorAll('[data-edit-student]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!studentForm) return;
        studentForm.querySelector('[name="id"]').value = btn.getAttribute('data-id') || '';
        studentForm.querySelector('[name="fullName"]').value = btn.getAttribute('data-full-name') || '';
        studentForm.querySelector('[name="email"]').value = btn.getAttribute('data-email') || '';
        studentForm.querySelector('[name="guardianContact"]').value = btn.getAttribute('data-guardian-contact') || '';
        studentForm.querySelector('[name="country"]').value = btn.getAttribute('data-country') || '';
        studentForm.querySelector('[name="region"]').value = btn.getAttribute('data-region') || 'EUROPE';
        studentForm.querySelector('[name="timezone"]').value = btn.getAttribute('data-timezone') || '';
        studentForm.querySelector('[name="programTrack"]').value = btn.getAttribute('data-program-track') || '';
        studentForm.querySelector('[name="isActive"]').checked = btn.getAttribute('data-active') === 'true';
        openModal('modal-create-student');
      });
    });

    // ── Classes Create/Delete & Schedules ──
    var classForm = document.getElementById('form-class');
    if (classForm) {
      classForm.addEventListener('submit', async function (event) {
        event.preventDefault();
        var fd = new FormData(classForm);
        var studentSelect = classForm.querySelector('[name="studentIds"]');
        var studentIds = studentSelect
          ? Array.from(studentSelect.selectedOptions).map(function (o) {
              return o.value;
            })
          : [];
        var payload = {
          title: String(fd.get('title') || '').trim(),
          subject: String(fd.get('subject') || '').trim(),
          region: String(fd.get('region') || 'EUROPE'),
          tutorProfileId: String(fd.get('tutorProfileId') || '').trim(),
          meetingUrl: String(fd.get('meetingUrl') || '').trim(),
        };
        if (studentIds.length > 0) payload.studentIds = studentIds;
        try {
          await apiJson('POST', '/api/admin/classes', payload);
          showToast('Class created.', false);
          closeModal('modal-create-class');
          window.setTimeout(function () {
            window.location.reload();
          }, 500);
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }

    document.querySelectorAll('[data-delete-class]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var id = btn.getAttribute('data-id');
        try {
          await apiJson('DELETE', '/api/admin/classes/' + encodeURIComponent(id));
          showToast('Class deleted.', false);
          var row = document.querySelector('tr[data-class-id="' + id + '"]');
          if (row) row.remove();
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });

    var scheduleForm = document.getElementById('form-schedule');
    document.querySelectorAll('[data-add-schedule]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (!scheduleForm) return;
        scheduleForm.reset();
        scheduleForm.querySelector('[name="classId"]').value = btn.getAttribute('data-class-id') || '';
        var label = document.getElementById('schedule-class-label');
        if (label) label.textContent = 'Class: ' + (btn.getAttribute('data-class-title') || '');
        openModal('modal-create-schedule');
      });
    });

    if (scheduleForm) {
      scheduleForm.addEventListener('submit', async function (event) {
        event.preventDefault();
        var fd = new FormData(scheduleForm);
        var classId = String(fd.get('classId') || '').trim();
        var payload = {
          dayOfWeek: Number(fd.get('dayOfWeek')),
          startTimeUtc: String(fd.get('startTimeUtc') || '').trim(),
          durationMinutes: Number(fd.get('durationMinutes')),
          tutorTimezone: String(fd.get('tutorTimezone') || '').trim(),
          studentTimezone: String(fd.get('studentTimezone') || '').trim(),
          isRecurring: scheduleForm.querySelector('[name="isRecurring"]').checked,
          effectiveFrom: String(fd.get('effectiveFrom') || '').trim(),
        };
        try {
          await apiJson('POST', '/api/admin/classes/' + encodeURIComponent(classId) + '/schedules', payload);
          showToast('Schedule slot added.', false);
          closeModal('modal-create-schedule');
          window.setTimeout(function () {
            window.location.reload();
          }, 500);
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }

    // ── Monitoring Filter ──
    var monFilterForm = document.getElementById('form-monitoring-filter');
    if (monFilterForm) {
      monFilterForm.addEventListener('submit', async function (event) {
        event.preventDefault();
        var params = new URLSearchParams();
        var tutorId = document.getElementById('mon-tutor-filter').value;
        var status = document.getElementById('mon-status-filter').value;
        if (tutorId) params.set('tutorProfileId', tutorId);
        if (status) params.set('attendanceStatus', status);
        try {
          var data = await apiJson('GET', '/api/admin/monitoring?' + params.toString());
          var adherenceBody = document.getElementById('monitoring-adherence-tbody');
          if (adherenceBody) {
            adherenceBody.innerHTML = '';
            (data.adherenceByTutor || []).forEach(function (item) {
              var tr = document.createElement('tr');
              tr.appendChild(createCell(item.tutorName + ' (' + item.tutorEmail + ')'));
              tr.appendChild(createCell(item.expectedWeeklySlots));
              tr.appendChild(createCell(item.totalNotes));
              tr.appendChild(createCell(item.completedCount));
              tr.appendChild(createCell(item.adherenceRatePct + '%'));
              tr.appendChild(createCell(item.lastSessionDate ? String(item.lastSessionDate).slice(0, 10) : 'No sessions yet'));
              adherenceBody.appendChild(tr);
            });
          }
          var notesBody = document.getElementById('monitoring-notes-tbody');
          if (notesBody) {
            notesBody.innerHTML = '';
            (data.sessionNotes || []).forEach(function (n) {
              var tr = document.createElement('tr');
              tr.appendChild(createCell(n.tuitionClass ? n.tuitionClass.title : ''));
              tr.appendChild(createCell(n.tutorProfile && n.tutorProfile.user ? n.tutorProfile.user.fullName : ''));
              tr.appendChild(createCell(String(n.sessionDate || '').slice(0, 10)));
              tr.appendChild(createCell(n.attendanceStatus));
              tr.appendChild(createCell(n.topicsCovered));
              tr.appendChild(createCell(n.notes));
              notesBody.appendChild(tr);
            });
          }
          showToast('Monitoring filters applied.', false);
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }

    // ── Inquiries Filter & Triage ──
    var inquiryFilter = document.getElementById('inquiry-status-filter');
    if (inquiryFilter) {
      inquiryFilter.addEventListener('change', function () {
        var val = inquiryFilter.value;
        document.querySelectorAll('#inquiries-tbody tr[data-inquiry-id]').forEach(function (row) {
          row.hidden = Boolean(val && row.getAttribute('data-status') !== val);
        });
      });
    }

    document.querySelectorAll('[data-triage-save]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        var id = btn.getAttribute('data-triage-save');
        var select = document.querySelector('[data-inquiry-select="' + id + '"]');
        if (!select) return;
        var nextStatus = select.value;
        try {
          await apiJson('PATCH', '/api/admin/inquiries/' + encodeURIComponent(id), { status: nextStatus });
          var row = document.querySelector('tr[data-inquiry-id="' + id + '"]');
          if (row) {
            row.setAttribute('data-status', nextStatus);
            var badge = row.querySelector('.badge--info, .badge--warning, .badge--success');
            if (badge) badge.textContent = nextStatus;
          }
          showToast('Inquiry updated to ' + nextStatus + '.', false);
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
  });
})();
