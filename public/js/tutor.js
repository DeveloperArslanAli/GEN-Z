(function () {
  var ATTENDANCE_LABELS = {
    COMPLETED: 'Completed',
    STUDENT_ABSENT: 'Student Absent',
    RESCHEDULED: 'Rescheduled',
    MISSED: 'Missed',
  };

  var ATTENDANCE_BADGES = {
    COMPLETED: 'badge--success',
    STUDENT_ABSENT: 'badge--warning',
    RESCHEDULED: 'badge--info',
    MISSED: 'badge--danger',
  };

  function formatUtcDateLabel(isoOrDate) {
    var parsed = new Date(isoOrDate);
    if (Number.isNaN(parsed.getTime())) {
      return String(isoOrDate || '');
    }
    return new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    }).format(parsed);
  }

  function toDateInputValue(isoOrDate) {
    if (typeof isoOrDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(isoOrDate)) {
      return isoOrDate.slice(0, 10);
    }
    var parsed = new Date(isoOrDate);
    if (Number.isNaN(parsed.getTime())) {
      return '';
    }
    return parsed.toISOString().slice(0, 10);
  }

  function clearChildren(node) {
    while (node.firstChild) {
      node.removeChild(node.firstChild);
    }
  }

  function buildDetailItem(label, value) {
    var li = document.createElement('li');
    var strong = document.createElement('strong');
    strong.textContent = label + ': ';
    li.appendChild(strong);
    li.appendChild(document.createTextNode(value));
    return li;
  }

  document.addEventListener('DOMContentLoaded', function () {
    // 1. Accessible Tabs
    var tablist = document.querySelector('[role="tablist"]');
    var tabs = tablist
      ? Array.prototype.slice.call(
          tablist.querySelectorAll('[role="tab"][data-tutor-tab]'),
        )
      : [];
    var panels = Array.prototype.slice.call(
      document.querySelectorAll('[role="tabpanel"][data-tutor-panel]'),
    );

    function activateTab(tabKey) {
      tabs.forEach(function (tab) {
        var isMatch = tab.getAttribute('data-tutor-tab') === tabKey;
        tab.setAttribute('aria-selected', isMatch ? 'true' : 'false');
        tab.classList.toggle('tab--active', isMatch);
        tab.setAttribute('tabindex', isMatch ? '0' : '-1');
      });

      panels.forEach(function (panel) {
        var isMatch = panel.getAttribute('data-tutor-panel') === tabKey;
        panel.hidden = !isMatch;
      });
    }

    tabs.forEach(function (tab, index) {
      tab.addEventListener('click', function () {
        var key = tab.getAttribute('data-tutor-tab');
        if (key) {
          activateTab(key);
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
          var key = targetTab.getAttribute('data-tutor-tab');
          if (key) {
            activateTab(key);
            targetTab.focus();
          }
        }
      });
    });

    var newNoteBtn = document.getElementById('new-session-note-btn');
    if (newNoteBtn) {
      newNoteBtn.addEventListener('click', function () {
        activateTab('notes');
        var classSelect = document.getElementById('note-tuitionClassId');
        if (classSelect) {
          classSelect.focus();
        }
      });
    }

    // 2. Enrolled Students Roster Toggle + Fetch
    var studentButtons = Array.prototype.slice.call(
      document.querySelectorAll('[data-load-students]'),
    );

    studentButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        var classId = btn.getAttribute('data-load-students');
        var container = document.getElementById('students-container-' + classId);
        if (!classId || !container) {
          return;
        }

        var isExpanded = btn.getAttribute('aria-expanded') === 'true';
        if (isExpanded) {
          btn.setAttribute('aria-expanded', 'false');
          container.hidden = true;
          return;
        }

        btn.setAttribute('aria-expanded', 'true');
        container.hidden = false;

        if (container.getAttribute('data-loaded') === 'true') {
          return;
        }

        clearChildren(container);
        var loadingMsg = document.createElement('p');
        loadingMsg.textContent = 'Loading enrolled students...';
        container.appendChild(loadingMsg);

        fetch('/api/tutor/classes/' + encodeURIComponent(classId) + '/students', {
          method: 'GET',
          credentials: 'same-origin',
        })
          .then(function (res) {
            if (!res.ok) {
              throw new Error('Failed to load students');
            }
            return res.json();
          })
          .then(function (students) {
            clearChildren(container);
            container.setAttribute('data-loaded', 'true');

            if (!Array.isArray(students) || students.length === 0) {
              var emptyCard = document.createElement('div');
              emptyCard.className = 'card card--subtle';
              var emptyText = document.createElement('p');
              emptyText.textContent = 'No active students enrolled in this class.';
              emptyCard.appendChild(emptyText);
              container.appendChild(emptyCard);
              return;
            }

            students.forEach(function (student) {
              var card = document.createElement('div');
              card.className = 'card card--subtle stack-sm';

              var heading = document.createElement('strong');
              heading.textContent = student.fullName || 'Student';
              card.appendChild(heading);

              var list = document.createElement('ul');
              list.className = 'detail-list';
              list.appendChild(
                buildDetailItem(
                  'Location',
                  (student.country || '') + ' (' + (student.region || '') + ')',
                ),
              );
              list.appendChild(
                buildDetailItem('Timezone', student.timezone || 'UTC'),
              );
              list.appendChild(
                buildDetailItem('Program', student.programTrack || 'Tuition'),
              );
              if (student.email) {
                list.appendChild(buildDetailItem('Email', student.email));
              }
              if (student.guardianContact) {
                list.appendChild(
                  buildDetailItem('Guardian Contact', student.guardianContact),
                );
              }
              card.appendChild(list);
              container.appendChild(card);
            });
          })
          .catch(function () {
            clearChildren(container);
            var errAlert = document.createElement('div');
            errAlert.className = 'alert alert--error';
            errAlert.setAttribute('role', 'alert');
            errAlert.textContent = 'Unable to load enrolled students right now.';
            container.appendChild(errAlert);
          });
      });
    });

    // 3. Session Notes Rendering & Edit Dialog
    var notesListEl = document.getElementById('session-notes-list');
    var notesEmptyEl = document.getElementById('session-notes-empty');
    var notesCountBadge = document.getElementById('session-notes-count-badge');
    var notesFilterSelect = document.getElementById('notes-class-filter');

    var editDialog = document.getElementById('edit-note-dialog');
    var editForm = document.getElementById('session-note-edit-form');
    var editErrorBanner = document.getElementById('edit-note-error-banner');
    var editErrorText = document.getElementById('edit-note-error-text');
    var editDateInput = document.getElementById('edit-note-date');
    var editStatusSelect = document.getElementById('edit-note-status');
    var editTopicsInput = document.getElementById('edit-note-topics');
    var editHomeworkInput = document.getElementById('edit-note-homework');
    var editNotesTextarea = document.getElementById('edit-note-notes');
    var editSubmitBtn = document.getElementById('edit-note-submit-btn');
    var editCancelBtn = document.getElementById('edit-note-cancel-btn');
    var activeEditNoteId = null;

    function openEditDialogFromButton(btn) {
      if (!editDialog || !editForm) {
        return;
      }
      activeEditNoteId = btn.getAttribute('data-edit-note-id');
      if (editErrorBanner) {
        editErrorBanner.hidden = true;
      }
      if (editDateInput) {
        editDateInput.value = btn.getAttribute('data-note-date') || '';
      }
      if (editStatusSelect) {
        editStatusSelect.value =
          btn.getAttribute('data-note-status') || 'COMPLETED';
      }
      if (editTopicsInput) {
        editTopicsInput.value = btn.getAttribute('data-note-topics') || '';
      }
      if (editHomeworkInput) {
        editHomeworkInput.value = btn.getAttribute('data-note-homework') || '';
      }
      if (editNotesTextarea) {
        editNotesTextarea.value = btn.getAttribute('data-note-notes') || '';
      }
      if (typeof editDialog.showModal === 'function') {
        editDialog.showModal();
      } else {
        editDialog.setAttribute('open', 'open');
      }
    }

    function closeEditDialog() {
      if (!editDialog) {
        return;
      }
      activeEditNoteId = null;
      if (typeof editDialog.close === 'function') {
        editDialog.close();
      } else {
        editDialog.removeAttribute('open');
      }
    }

    if (editCancelBtn) {
      editCancelBtn.addEventListener('click', closeEditDialog);
    }

    if (notesListEl) {
      notesListEl.addEventListener('click', function (event) {
        var target = event.target;
        if (!target || typeof target.closest !== 'function') {
          return;
        }
        var editBtn = target.closest('[data-edit-note-id]');
        if (editBtn) {
          openEditDialogFromButton(editBtn);
        }
      });
    }

    function createNoteCardElement(note, canEdit) {
      var article = document.createElement('article');
      article.className = 'card card--flex stack-sm';
      article.setAttribute('data-note-id', note.id);
      article.setAttribute('data-class-id', note.tuitionClassId);

      var meta = document.createElement('div');
      meta.className = 'card__meta';

      var badge = document.createElement('span');
      badge.className =
        'badge ' + (ATTENDANCE_BADGES[note.attendanceStatus] || 'badge--info');
      badge.textContent =
        ATTENDANCE_LABELS[note.attendanceStatus] || note.attendanceStatus;
      meta.appendChild(badge);

      var dateSpan = document.createElement('span');
      dateSpan.textContent = formatUtcDateLabel(note.sessionDate);
      meta.appendChild(dateSpan);

      article.appendChild(meta);

      var title = document.createElement('h3');
      title.textContent =
        (note.tuitionClass && note.tuitionClass.title) || 'Assigned Class';
      article.appendChild(title);

      var list = document.createElement('ul');
      list.className = 'detail-list';
      list.appendChild(buildDetailItem('Topics Covered', note.topicsCovered || ''));
      if (note.homework) {
        list.appendChild(buildDetailItem('Homework', note.homework));
      }
      list.appendChild(buildDetailItem('Notes', note.notes || ''));
      article.appendChild(list);

      if (canEdit) {
        var actions = document.createElement('div');
        actions.className = 'card__actions';
        var editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn btn--secondary';
        editBtn.setAttribute('data-edit-note-id', note.id);
        editBtn.setAttribute('data-note-date', toDateInputValue(note.sessionDate));
        editBtn.setAttribute('data-note-status', note.attendanceStatus);
        editBtn.setAttribute('data-note-topics', note.topicsCovered || '');
        editBtn.setAttribute('data-note-homework', note.homework || '');
        editBtn.setAttribute('data-note-notes', note.notes || '');
        editBtn.textContent = 'Edit Note';
        actions.appendChild(editBtn);
        article.appendChild(actions);
      }

      return article;
    }

    function updateNotesCountBadge(delta) {
      if (!notesCountBadge) {
        return;
      }
      var currentText = notesCountBadge.textContent || '0';
      var match = /\d+/.exec(currentText);
      var currentVal = match ? Number(match[0]) : 0;
      var nextVal = Math.max(0, currentVal + delta);
      notesCountBadge.textContent = nextVal + ' Total Notes';
    }

    if (notesFilterSelect && notesListEl) {
      notesFilterSelect.addEventListener('change', function () {
        var selectedClassId = notesFilterSelect.value.trim();
        var selectedTutor =
          notesFilterSelect.getAttribute('data-selected-tutor') || '';
        var params = new URLSearchParams();
        if (selectedClassId) {
          params.set('classId', selectedClassId);
        }
        if (selectedTutor) {
          params.set('tutorProfileId', selectedTutor);
        }
        var qs = params.toString();
        var url = '/api/tutor/session-notes' + (qs ? '?' + qs : '');

        fetch(url, {
          method: 'GET',
          credentials: 'same-origin',
        })
          .then(function (res) {
            if (!res.ok) {
              throw new Error('Failed to filter notes');
            }
            return res.json();
          })
          .then(function (notes) {
            clearChildren(notesListEl);
            var canAuthor = Boolean(
              document.getElementById('session-note-create-form'),
            );
            if (!Array.isArray(notes) || notes.length === 0) {
              if (notesEmptyEl) {
                notesEmptyEl.hidden = false;
              }
              return;
            }
            if (notesEmptyEl) {
              notesEmptyEl.hidden = true;
            }
            notes.forEach(function (note) {
              notesListEl.appendChild(createNoteCardElement(note, canAuthor));
            });
          })
          .catch(function () {
            // Preserve existing rendered notes on transient error
          });
      });
    }

    // 4. Create Session Note Form Submission
    var createForm = document.getElementById('session-note-create-form');
    if (createForm) {
      var fields = {
        tuitionClassId: document.getElementById('note-tuitionClassId'),
        sessionDate: document.getElementById('note-sessionDate'),
        attendanceStatus: document.getElementById('note-attendanceStatus'),
        topicsCovered: document.getElementById('note-topicsCovered'),
        homework: document.getElementById('note-homework'),
        notes: document.getElementById('note-notes'),
      };
      var errors = {
        tuitionClassId: document.getElementById('note-tuitionClassId-error'),
        sessionDate: document.getElementById('note-sessionDate-error'),
        attendanceStatus: document.getElementById('note-attendanceStatus-error'),
        topicsCovered: document.getElementById('note-topicsCovered-error'),
        homework: document.getElementById('note-homework-error'),
        notes: document.getElementById('note-notes-error'),
      };
      var createErrorBanner = document.getElementById('note-error-banner');
      var createErrorText = document.getElementById('note-error-text');
      var createSuccessBanner = document.getElementById('note-success-banner');
      var createSuccessText = document.getElementById('note-success-text');
      var createSubmitBtn = document.getElementById('note-submit-btn');

      function clearCreateErrors() {
        if (createErrorBanner) {
          createErrorBanner.hidden = true;
        }
        if (createErrorText) {
          createErrorText.textContent = '';
        }
        Object.keys(fields).forEach(function (key) {
          if (fields[key]) {
            fields[key].removeAttribute('aria-invalid');
          }
          if (errors[key]) {
            errors[key].textContent = '';
            errors[key].hidden = true;
          }
        });
      }

      function markCreateInvalid(key, msg) {
        if (fields[key]) {
          fields[key].setAttribute('aria-invalid', 'true');
        }
        if (errors[key]) {
          errors[key].textContent = msg;
          errors[key].hidden = false;
        }
      }

      createForm.addEventListener('submit', function (event) {
        event.preventDefault();
        clearCreateErrors();
        if (createSuccessBanner) {
          createSuccessBanner.hidden = true;
        }

        var tuitionClassId = fields.tuitionClassId
          ? fields.tuitionClassId.value.trim()
          : '';
        var sessionDate = fields.sessionDate
          ? fields.sessionDate.value.trim()
          : '';
        var attendanceStatus = fields.attendanceStatus
          ? fields.attendanceStatus.value.trim()
          : '';
        var topicsCovered = fields.topicsCovered
          ? fields.topicsCovered.value.trim()
          : '';
        var homework = fields.homework ? fields.homework.value.trim() : '';
        var notes = fields.notes ? fields.notes.value.trim() : '';

        var firstInvalid = null;
        function checkInvalid(key, cond, msg) {
          if (cond) {
            markCreateInvalid(key, msg);
            if (!firstInvalid && fields[key]) {
              firstInvalid = fields[key];
            }
          }
        }

        checkInvalid(
          'tuitionClassId',
          !tuitionClassId,
          'Please select an assigned class.',
        );
        checkInvalid(
          'sessionDate',
          !sessionDate,
          'Please enter a valid session date.',
        );
        checkInvalid(
          'attendanceStatus',
          !ATTENDANCE_LABELS[attendanceStatus],
          'Please select a valid attendance status.',
        );
        checkInvalid(
          'topicsCovered',
          topicsCovered.length < 2 || topicsCovered.length > 500,
          'Topics covered must be between 2 and 500 characters.',
        );
        checkInvalid(
          'homework',
          homework.length > 1000,
          'Homework must be 1000 characters or fewer.',
        );
        checkInvalid(
          'notes',
          notes.length < 2 || notes.length > 2000,
          'Session notes must be between 2 and 2000 characters.',
        );

        if (firstInvalid) {
          if (createErrorText && createErrorBanner) {
            createErrorText.textContent =
              'Please correct the highlighted session note fields.';
            createErrorBanner.hidden = false;
          }
          firstInvalid.focus();
          return;
        }

        var payload = {
          tuitionClassId: tuitionClassId,
          sessionDate: sessionDate,
          attendanceStatus: attendanceStatus,
          topicsCovered: topicsCovered,
          notes: notes,
        };
        if (homework) {
          payload.homework = homework;
        }

        if (createSubmitBtn) {
          createSubmitBtn.disabled = true;
        }

        fetch('/api/tutor/session-notes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(payload),
        })
          .then(function (res) {
            return res
              .json()
              .catch(function () {
                return {};
              })
              .then(function (data) {
                return { ok: res.ok, data: data };
              });
          })
          .then(function (result) {
            if (!result.ok) {
              var msg =
                (result.data && result.data.message) ||
                'Unable to save session note.';
              if (Array.isArray(msg)) {
                msg = msg.join(' ');
              }
              if (createErrorText && createErrorBanner) {
                createErrorText.textContent = String(msg);
                createErrorBanner.hidden = false;
              }
              return;
            }

            if (notesListEl && result.data && result.data.id) {
              var card = createNoteCardElement(result.data, true);
              notesListEl.insertBefore(card, notesListEl.firstChild);
              if (notesEmptyEl) {
                notesEmptyEl.hidden = true;
              }
              updateNotesCountBadge(1);
            }

            if (fields.topicsCovered) {
              fields.topicsCovered.value = '';
            }
            if (fields.homework) {
              fields.homework.value = '';
            }
            if (fields.notes) {
              fields.notes.value = '';
            }

            if (createSuccessText && createSuccessBanner) {
              createSuccessText.textContent =
                'Session note saved and recorded in the audit log.';
              createSuccessBanner.hidden = false;
            }
          })
          .catch(function () {
            if (createErrorText && createErrorBanner) {
              createErrorText.textContent =
                'A network error occurred while saving the session note.';
              createErrorBanner.hidden = false;
            }
          })
          .finally(function () {
            if (createSubmitBtn) {
              createSubmitBtn.disabled = false;
            }
          });
      });
    }

    // 5. Edit Session Note Form Submission
    if (editForm) {
      editForm.addEventListener('submit', function (event) {
        event.preventDefault();
        if (!activeEditNoteId) {
          closeEditDialog();
          return;
        }
        if (editErrorBanner) {
          editErrorBanner.hidden = true;
        }

        var sessionDate = editDateInput ? editDateInput.value.trim() : '';
        var attendanceStatus = editStatusSelect
          ? editStatusSelect.value.trim()
          : '';
        var topicsCovered = editTopicsInput ? editTopicsInput.value.trim() : '';
        var homework = editHomeworkInput ? editHomeworkInput.value.trim() : '';
        var notes = editNotesTextarea ? editNotesTextarea.value.trim() : '';

        if (
          !sessionDate ||
          !ATTENDANCE_LABELS[attendanceStatus] ||
          topicsCovered.length < 2 ||
          notes.length < 2
        ) {
          if (editErrorText && editErrorBanner) {
            editErrorText.textContent =
              'Please provide valid session date, status, topics covered, and notes.';
            editErrorBanner.hidden = false;
          }
          return;
        }

        if (editSubmitBtn) {
          editSubmitBtn.disabled = true;
        }

        fetch(
          '/api/tutor/session-notes/' + encodeURIComponent(activeEditNoteId),
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({
              sessionDate: sessionDate,
              attendanceStatus: attendanceStatus,
              topicsCovered: topicsCovered,
              homework: homework,
              notes: notes,
            }),
          },
        )
          .then(function (res) {
            return res
              .json()
              .catch(function () {
                return {};
              })
              .then(function (data) {
                return { ok: res.ok, data: data };
              });
          })
          .then(function (result) {
            if (!result.ok) {
              var msg =
                (result.data && result.data.message) ||
                'Unable to update session note.';
              if (Array.isArray(msg)) {
                msg = msg.join(' ');
              }
              if (editErrorText && editErrorBanner) {
                editErrorText.textContent = String(msg);
                editErrorBanner.hidden = false;
              }
              return;
            }

            if (notesListEl && result.data && result.data.id) {
              var oldCard = notesListEl.querySelector(
                '[data-note-id="' + result.data.id + '"]',
              );
              var updatedCard = createNoteCardElement(result.data, true);
              if (oldCard) {
                notesListEl.replaceChild(updatedCard, oldCard);
              }
            }
            closeEditDialog();
          })
          .catch(function () {
            if (editErrorText && editErrorBanner) {
              editErrorText.textContent =
                'A network error occurred while updating the session note.';
              editErrorBanner.hidden = false;
            }
          })
          .finally(function () {
            if (editSubmitBtn) {
              editSubmitBtn.disabled = false;
            }
          });
      });
    }
  });
})();
