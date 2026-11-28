(function () {
  const auth = window.ZiweiAuth
  let currentUser = null

  function promptAdminPin() {
    const pin = prompt('此操作需要管理員 PIN，請輸入：')
    if (!pin) return null
    return pin
  }

  function setView(view) {
    const adminPanel = document.getElementById('adminPanel')
    const appRoot = document.getElementById('appRoot')
    const toolbar = document.getElementById('appToolbar')

    if (view === 'admin') {
      if (adminPanel) adminPanel.hidden = false
      if (appRoot) appRoot.hidden = true
      if (toolbar) toolbar.hidden = true
      return
    }

    if (adminPanel) adminPanel.hidden = true
    if (appRoot) appRoot.hidden = false
    if (toolbar) toolbar.hidden = false
  }

  function renderUserActions(user) {
    const actions = []

    if (user.role === 'admin') {
      if (auth.isSuperAdminUser(currentUser) && user.id !== currentUser.id && !user.isSuperAdmin) {
        actions.push(
          '<button type="button" data-revoke-admin="' + user.id + '" data-name="' + user.name + '">取消管理員</button>',
        )
      }
      return actions.length
        ? '<div class="admin-actions">' + actions.join('') + '</div>'
        : '—'
    }

    if (user.status === 'pending') {
      actions.push(
        '<button type="button" data-view-charts="' + user.id + '" data-name="' + user.name + '">查看命盤</button>',
        '<button type="button" data-approve="' + user.id + '">開通</button>',
        '<button type="button" data-grant-membership="' + user.id + '" data-name="' + user.name + '">開通付費</button>',
        '<button type="button" class="danger" data-reject="' + user.id + '">拒絕</button>',
        (auth.isSuperAdminUser(currentUser)
          ? '<button type="button" data-make-admin="' + user.id + '" data-name="' + user.name + '">設為管理員</button>'
          : ''),
      )
    } else if (user.status === 'approved') {
      actions.push(
        '<button type="button" data-view-charts="' + user.id + '" data-name="' + user.name + '">查看命盤</button>',
        user.membershipActive
          ? '<button type="button" data-grant-membership="' + user.id + '" data-name="' + user.name + '" data-extend="1" data-expires-at="' + escapeAdminHtml(user.membershipExpiresAt || '') + '">延長付費</button>' +
            '<button type="button" data-set-expiry="' + user.id + '" data-name="' + user.name + '" data-expires-at="' + escapeAdminHtml(user.membershipExpiresAt || '') + '">調整到期日</button>' +
            '<button type="button" class="danger" data-revoke-membership="' + user.id + '" data-name="' + user.name + '" data-expires-at="' + escapeAdminHtml(user.membershipExpiresAt || '') + '">取消付費</button>'
          : '<button type="button" data-grant-membership="' + user.id + '" data-name="' + user.name + '">開通付費</button>' +
            (Number(user.dailyChartLimit) === 5
              ? '<button type="button" data-set-daily-chart-limit="' + user.id + '" data-name="' + user.name + '" data-limit="3">恢復3次</button>'
              : '<button type="button" data-set-daily-chart-limit="' + user.id + '" data-name="' + user.name + '" data-limit="5">每日5次</button>') +
            (Number(user.savedChartLimit) === 10
              ? '<button type="button" data-set-saved-chart-limit="' + user.id + '" data-name="' + user.name + '" data-limit="0">取消可存</button>'
              : '<button type="button" data-set-saved-chart-limit="' + user.id + '" data-name="' + user.name + '" data-limit="10">可存10筆</button>'),
        user.starDrawEnabled
          ? '<button type="button" class="danger" data-disable-star-draw="' + user.id + '" data-name="' + user.name + '">取消神牌</button>'
          : '<button type="button" data-enable-star-draw="' + user.id + '" data-name="' + user.name + '">' +
              (user.starDrawRequestPending ? '開通神牌（已申請）' : '開通神牌') +
            '</button>',
        '<button type="button" data-reset="' + user.id + '" data-name="' + user.name + '">重設密碼</button>',
        (auth.isSuperAdminUser(currentUser)
          ? '<button type="button" data-make-admin="' + user.id + '" data-name="' + user.name + '">設為管理員</button>'
          : ''),
      )
    } else {
      actions.push(
        '<button type="button" data-view-charts="' + user.id + '" data-name="' + user.name + '">查看命盤</button>',
        '<button type="button" data-reset="' + user.id + '" data-name="' + user.name + '">重設密碼</button>',
      )
    }

    if (user.role !== 'admin') {
      actions.push(
        '<button type="button" class="danger" data-delete="' + user.id + '" data-name="' + user.name + '">刪除</button>',
      )
    }

    return '<div class="admin-actions">' + actions.join('') + '</div>'
  }

  async function makeUserAdmin(id, name) {
    if (!confirm('確定要將「' + name + '」設為管理員？\n對方將可審核會員並管理帳號。')) return
    await auth.api('/api/admin/users/' + id + '/make-admin', { method: 'POST' })
    alert('已設為管理員')
  }

  async function revokeUserAdmin(id, name) {
    if (!confirm('確定要取消「' + name + '」的管理員權限？')) return
    await auth.api('/api/admin/users/' + id + '/revoke-admin', { method: 'POST' })
    alert('已取消管理員權限')
  }

  async function deleteUserAccount(id, name) {
    if (!confirm('確定要永久刪除「' + name + '」的帳號？\n此操作無法復原。')) return
    await auth.api('/api/admin/users/' + id, { method: 'DELETE' })
    alert('帳號已刪除')
  }

  async function resetUserPassword(id, name) {
    const password = prompt('請輸入「' + name + '」的新密碼（至少 8 字元）：')
    if (!password) return
    if (password.length < 8) {
      alert('密碼至少 8 個字元')
      return
    }
    await auth.api('/api/admin/users/' + id + '/reset-password', {
      method: 'POST',
      body: JSON.stringify({ password }),
    })
    alert('密碼已重設，請通知會員使用新密碼登入')
  }

  const MEMBERSHIP_PLAN_OPTIONS = [
    { id: 'member_monthly', label: '付費會員 · 單月（30 天）', days: 30 },
    { id: 'member_half_year', label: '付費會員 · 半年（182 天）', days: 182 },
    { id: 'member_yearly', label: '付費會員 · 一年（365 天）', days: 365 },
    { id: 'member_lifetime', label: '終身開通', lifetime: true },
  ]

  function findMembershipPlan(planId) {
    return MEMBERSHIP_PLAN_OPTIONS.find(function (plan) {
      return plan.id === planId
    })
  }

  function formatGrantExpiryPreview(iso) {
    if (!iso) return '尚未開通'
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return '尚未開通'
    if (d.getFullYear() >= 2099) return '終身'
    if (d.getTime() <= Date.now()) return d.toLocaleDateString('zh-TW') + '（已過期）'
    return d.toLocaleDateString('zh-TW')
  }

  function previewMembershipExpiry(currentExpiresAt, planId) {
    const plan = findMembershipPlan(planId)
    if (!plan) return '—'
    if (plan.lifetime) return '終身'
    const now = Date.now()
    const base = currentExpiresAt
      ? Math.max(new Date(currentExpiresAt).getTime(), now)
      : now
    return new Date(base + plan.days * 24 * 60 * 60 * 1000).toLocaleDateString('zh-TW')
  }

  function updateGrantMembershipPreview(modal, currentExpiresAt) {
    const previewEl = modal.querySelector('#grantMembershipPreview')
    if (!previewEl) return
    const planId = modal.querySelector('[name=planId]').value
    const plan = findMembershipPlan(planId)
    previewEl.innerHTML =
      '<strong>目前有效至：</strong>' + formatGrantExpiryPreview(currentExpiresAt) +
      '<br><strong>操作後有效至：</strong>' + previewMembershipExpiry(currentExpiresAt, planId) +
      (plan && !plan.lifetime
        ? '<br><span class="auth-note">期限採累加制：若會員尚未到期，會在現有到期日上加天數。</span>'
        : plan && plan.lifetime
          ? '<br><span class="auth-note">終身開通將覆蓋現有到期日，請再三確認。</span>'
          : '')
  }

  function showGrantMembershipModal(userId, userName, isExtend, currentExpiresAt) {
    const existing = document.getElementById('grantMembershipModal')
    if (existing) existing.remove()

    const options = MEMBERSHIP_PLAN_OPTIONS.map(function (plan) {
      return '<option value="' + plan.id + '">' + plan.label + '</option>'
    }).join('')

    const modal = document.createElement('div')
    modal.id = 'grantMembershipModal'
    modal.className = 'password-modal'
    modal.innerHTML =
      '<div class="password-modal-card">' +
        '<h3>' + (isExtend ? '延長付費會員' : '開通付費會員') + '</h3>' +
        '<p class="auth-note">為「' + escapeAdminHtml(userName) + '」手動開通（線下付款），效果與線上訂閱相同。</p>' +
        '<form id="grantMembershipForm">' +
          '<label>訂閱方案<select name="planId" required>' + options + '</select></label>' +
          '<p class="auth-note" id="grantMembershipPreview"></p>' +
          '<div class="auth-error" id="grantMembershipError" hidden></div>' +
          '<div class="password-modal-actions">' +
            '<button type="button" class="secondary" id="cancelGrantMembership">取消</button>' +
            '<button type="submit" class="primary" id="submitGrantMembership">確認開通</button>' +
          '</div>' +
        '</form>' +
      '</div>'

    document.body.appendChild(modal)

    document.getElementById('cancelGrantMembership').addEventListener('click', function () {
      modal.remove()
    })

    modal.querySelector('[name=planId]').addEventListener('change', function () {
      updateGrantMembershipPreview(modal, currentExpiresAt)
    })
    updateGrantMembershipPreview(modal, currentExpiresAt)

    document.getElementById('grantMembershipForm').addEventListener('submit', async function (e) {
      e.preventDefault()
      const planId = modal.querySelector('[name=planId]').value
      const plan = findMembershipPlan(planId)
      const errorEl = document.getElementById('grantMembershipError')
      const submitBtn = document.getElementById('submitGrantMembership')
      const newExpiry = previewMembershipExpiry(currentExpiresAt, planId)
      const currentLabel = formatGrantExpiryPreview(currentExpiresAt)

      if (plan && plan.lifetime) {
        if (!confirm('您選擇「終身開通」，此操作請再三確認。\n\n確定要繼續？')) return
      }

      const confirmMsg =
        '確定要為「' + userName + '」' + (isExtend ? '延長' : '開通') + '付費會員？\n\n' +
        '方案：' + (plan ? plan.label : planId) + '\n' +
        '目前有效至：' + currentLabel + '\n' +
        '操作後有效至：' + newExpiry + '\n\n' +
        (plan && plan.lifetime
          ? '終身開通將覆蓋現有期限。'
          : '期限採累加制，請確認無誤。')

      if (!confirm(confirmMsg)) return

      if (submitBtn) submitBtn.disabled = true
      try {
        const payload = { planId: planId }
        if (plan && plan.lifetime) {
          const adminPin = promptAdminPin()
          if (!adminPin) {
            if (submitBtn) submitBtn.disabled = false
            return
          }
          payload.adminPin = adminPin
        }
        const data = await auth.api('/api/admin/users/' + userId + '/grant-membership', {
          method: 'POST',
          body: JSON.stringify(payload),
        })
        modal.remove()
        alert(
          '已為「' + userName + '」' + (isExtend ? '延長' : '開通') + ' ' + (data.planLabel || '付費會員') +
          '\n新的有效至：' + formatGrantExpiryPreview(data.user && data.user.membershipExpiresAt),
        )
        await renderAdminPanel()
      } catch (err) {
        if (errorEl) {
          errorEl.textContent = err.message
          errorEl.hidden = false
        }
        if (submitBtn) submitBtn.disabled = false
      }
    })
  }

  async function revokeUserMembership(id, name, expiresAt) {
    const expiryLabel = formatGrantExpiryPreview(expiresAt)
    if (
      !confirm(
        '確定要取消「' + name + '」的付費會員資格？\n\n' +
          '目前有效至：' + expiryLabel + '\n\n' +
          '取消後將降為免費會員，之後可重新開通或延長。',
      )
    ) {
      return
    }
    const adminPin = promptAdminPin()
    if (!adminPin) return
    await auth.api('/api/admin/users/' + id + '/revoke-membership', {
      method: 'POST',
      body: JSON.stringify({ adminPin: adminPin }),
    })
    alert('已取消「' + name + '」的付費會員資格')
    await renderAdminPanel()
  }

  function showSetExpiryModal(userId, userName, currentExpiresAt) {
    const existing = document.getElementById('setExpiryModal')
    if (existing) existing.remove()

    const currentLabel = formatGrantExpiryPreview(currentExpiresAt)
    const defaultDate = currentExpiresAt
      ? new Date(currentExpiresAt).toISOString().slice(0, 10)
      : new Date().toISOString().slice(0, 10)

    const modal = document.createElement('div')
    modal.id = 'setExpiryModal'
    modal.className = 'password-modal'
    modal.innerHTML =
      '<div class="password-modal-card">' +
        '<h3>調整付費到期日</h3>' +
        '<p class="auth-note">為「' + escapeAdminHtml(userName) + '」直接設定到期日（覆蓋累加結果，請謹慎操作）。</p>' +
        '<p class="auth-note"><strong>目前有效至：</strong>' + currentLabel + '</p>' +
        '<form id="setExpiryForm">' +
          '<label>新到期日<input type="date" name="expiresAt" value="' + defaultDate + '" required></label>' +
          '<label class="auth-note"><input type="checkbox" name="lifetime" value="1"> 設為終身</label>' +
          '<div class="auth-error" id="setExpiryError" hidden></div>' +
          '<div class="password-modal-actions">' +
            '<button type="button" class="secondary" id="cancelSetExpiry">取消</button>' +
            '<button type="submit" class="primary">確認更新</button>' +
          '</div>' +
        '</form>' +
      '</div>'

    document.body.appendChild(modal)

    document.getElementById('cancelSetExpiry').addEventListener('click', function () {
      modal.remove()
    })

    document.getElementById('setExpiryForm').addEventListener('submit', async function (e) {
      e.preventDefault()
      const errorEl = document.getElementById('setExpiryError')
      const lifetime = modal.querySelector('[name=lifetime]').checked
      const dateValue = modal.querySelector('[name=expiresAt]').value
      const nextValue = lifetime ? 'lifetime' : dateValue
      if (
        !confirm(
          '確定要將「' + userName + '」的到期日改為「' +
            (lifetime ? '終身' : dateValue) + '」？\n\n目前：' + currentLabel,
        )
      ) {
        return
      }
      const adminPin = promptAdminPin()
      if (!adminPin) return
      try {
        const data = await auth.api('/api/admin/users/' + userId + '/set-membership-expiry', {
          method: 'POST',
          body: JSON.stringify({ expiresAt: nextValue, adminPin: adminPin }),
        })
        modal.remove()
        alert(
          '已更新「' + userName + '」的到期日\n新的有效至：' +
            formatGrantExpiryPreview(data.user && data.user.membershipExpiresAt),
        )
        await renderAdminPanel()
      } catch (err) {
        if (errorEl) {
          errorEl.textContent = err.message
          errorEl.hidden = false
        }
      }
    })
  }

  function renderAuditLogs(logs) {
    if (!logs.length) {
      return '<p class="admin-member-note">尚無操作紀錄。</p>'
    }
    return (
      '<table class="admin-member-table admin-audit-table">' +
        '<thead><tr><th>時間</th><th>管理員</th><th>對象</th><th>操作</th><th>詳情</th></tr></thead>' +
        '<tbody>' +
          logs
            .map(function (log) {
              const details = log.details
                ? Object.keys(log.details)
                    .map(function (key) {
                      return key + '：' + String(log.details[key])
                    })
                    .join('；')
                : '—'
              return (
                '<tr>' +
                  '<td>' + new Date(log.createdAt).toLocaleString('zh-TW') + '</td>' +
                  '<td>' + escapeAdminHtml(log.adminName) + '</td>' +
                  '<td>' + escapeAdminHtml(log.targetUserName || '—') + '</td>' +
                  '<td>' + escapeAdminHtml(log.actionLabel || log.action) + '</td>' +
                  '<td>' + escapeAdminHtml(details) + '</td>' +
                '</tr>'
              )
            })
            .join('') +
        '</tbody>' +
      '</table>'
    )
  }

  function escapeAdminHtml(value) {
    return String(value || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
  }

  function showChangePasswordDialog() {
    const existing = document.getElementById('passwordModal')
    if (existing) existing.remove()

    const modal = document.createElement('div')
    modal.id = 'passwordModal'
    modal.className = 'password-modal'
    modal.innerHTML =
      '<div class="password-modal-card">' +
        '<h3>修改密碼</h3>' +
        '<form id="changePasswordForm">' +
          '<label>目前密碼<input type="password" name="currentPassword" required minlength="8"></label>' +
          '<label>新密碼<input type="password" name="newPassword" required minlength="8"></label>' +
          '<label>確認新密碼<input type="password" name="confirmPassword" required minlength="8"></label>' +
          '<div class="auth-error" id="changePasswordError" hidden></div>' +
          '<div class="password-modal-actions">' +
            '<button type="button" class="secondary" id="cancelChangePassword">取消</button>' +
            '<button type="submit" class="primary">更新密碼</button>' +
          '</div>' +
        '</form>' +
      '</div>'

    document.body.appendChild(modal)

    function closeModal() {
      modal.remove()
    }

    modal.addEventListener('click', function (e) {
      if (e.target === modal) closeModal()
    })
    document.getElementById('cancelChangePassword').addEventListener('click', closeModal)

    document.getElementById('changePasswordForm').addEventListener('submit', async function (e) {
      e.preventDefault()
      const form = e.target
      const errorEl = document.getElementById('changePasswordError')
      errorEl.hidden = true
      errorEl.textContent = ''
      try {
        const data = await auth.api('/api/auth/change-password', {
          method: 'POST',
          body: JSON.stringify({
            currentPassword: form.currentPassword.value,
            newPassword: form.newPassword.value,
            confirmPassword: form.confirmPassword.value,
          }),
        })
        alert(data.message || '密碼已更新')
        closeModal()
      } catch (err) {
        errorEl.textContent = err.message
        errorEl.hidden = false
      }
    })
  }

  let adminMemberTab = 'free'
  let adminChartSearchQuery = ''

  function bindAdminPanelEvents(panel) {
    panel.querySelectorAll('[data-admin-tab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        renderAdminPanel(btn.dataset.adminTab)
      })
    })

    const backBtn = document.getElementById('backToAppBtn')
    if (backBtn) {
      backBtn.addEventListener('click', function () {
        enterApp(currentUser)
      })
    }

    panel.querySelectorAll('[data-approve]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        await auth.api('/api/admin/users/' + btn.dataset.approve + '/approve', { method: 'POST' })
        await renderAdminPanel()
      })
    })

    panel.querySelectorAll('[data-reject]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        await auth.api('/api/admin/users/' + btn.dataset.reject + '/reject', { method: 'POST' })
        await renderAdminPanel()
      })
    })

    panel.querySelectorAll('[data-reset]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        try {
          await resetUserPassword(btn.dataset.reset, btn.dataset.name)
          await renderAdminPanel()
        } catch (err) {
          alert(err.message)
        }
      })
    })

    panel.querySelectorAll('[data-make-admin]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        try {
          await makeUserAdmin(btn.dataset.makeAdmin, btn.dataset.name)
          await renderAdminPanel()
        } catch (err) {
          alert(err.message)
        }
      })
    })

    panel.querySelectorAll('[data-revoke-admin]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        try {
          await revokeUserAdmin(btn.dataset.revokeAdmin, btn.dataset.name)
          await renderAdminPanel()
        } catch (err) {
          alert(err.message)
        }
      })
    })

    panel.querySelectorAll('[data-delete]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        try {
          await deleteUserAccount(btn.dataset.delete, btn.dataset.name)
          await renderAdminPanel()
        } catch (err) {
          alert(err.message)
        }
      })
    })

    panel.querySelectorAll('[data-view-charts]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        try {
          await renderUserChartsPanel(btn.dataset.viewCharts, btn.dataset.name)
        } catch (err) {
          alert(err.message)
        }
      })
    })

    panel.querySelectorAll('[data-enable-star-draw]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        if (!confirm('確定要為「' + btn.dataset.name + '」開通神牌功能？')) return
        try {
          await auth.api('/api/admin/users/' + btn.dataset.enableStarDraw + '/enable-star-draw', { method: 'POST' })
          await renderAdminPanel()
        } catch (err) {
          alert(err.message)
        }
      })
    })

    panel.querySelectorAll('[data-disable-star-draw]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        if (!confirm('確定要取消「' + btn.dataset.name + '」的神牌功能？')) return
        try {
          await auth.api('/api/admin/users/' + btn.dataset.disableStarDraw + '/disable-star-draw', { method: 'POST' })
          await renderAdminPanel()
        } catch (err) {
          alert(err.message)
        }
      })
    })

    panel.querySelectorAll('[data-set-daily-chart-limit]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        const limit = Number(btn.dataset.limit)
        const label = limit === 5 ? '每日排盤 5 次' : '每日排盤 3 次'
        if (!confirm('確定要將「' + btn.dataset.name + '」設為' + label + '？')) return
        try {
          const data = await auth.api(
            '/api/admin/users/' + btn.dataset.setDailyChartLimit + '/set-daily-chart-limit',
            {
              method: 'POST',
              body: JSON.stringify({ limit: limit }),
            },
          )
          alert((data && data.message) || '已更新每日排盤次數')
          await renderAdminPanel()
        } catch (err) {
          alert(err.message)
        }
      })
    })

    panel.querySelectorAll('[data-set-saved-chart-limit]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        const limit = Number(btn.dataset.limit)
        const label = limit === 10 ? '可存自己的命盤 10 筆' : '取消可存命盤'
        if (!confirm('確定要將「' + btn.dataset.name + '」設為' + label + '？')) return
        try {
          const data = await auth.api(
            '/api/admin/users/' + btn.dataset.setSavedChartLimit + '/set-saved-chart-limit',
            {
              method: 'POST',
              body: JSON.stringify({ limit: limit }),
            },
          )
          alert((data && data.message) || '已更新可存命盤筆數')
          await renderAdminPanel()
        } catch (err) {
          alert(err.message)
        }
      })
    })

    panel.querySelectorAll('[data-grant-membership]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        showGrantMembershipModal(
          btn.dataset.grantMembership,
          btn.dataset.name,
          btn.dataset.extend === '1',
          btn.dataset.expiresAt || null,
        )
      })
    })

    panel.querySelectorAll('[data-set-expiry]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        showSetExpiryModal(
          btn.dataset.setExpiry,
          btn.dataset.name,
          btn.dataset.expiresAt || null,
        )
      })
    })

    panel.querySelectorAll('[data-revoke-membership]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        try {
          await revokeUserMembership(
            btn.dataset.revokeMembership,
            btn.dataset.name,
            btn.dataset.expiresAt || null,
          )
        } catch (err) {
          alert(err.message)
        }
      })
    })
  }

  function renderAdminMemberTabs(summary, activeTab, groupCount) {
    return (
      '<div class="admin-member-tabs">' +
        '<button type="button" class="admin-member-tab' + (activeTab === 'free' ? ' is-active' : '') + '" data-admin-tab="free">免費會員（' + summary.free + '）</button>' +
        '<button type="button" class="admin-member-tab' + (activeTab === 'paid' ? ' is-active' : '') + '" data-admin-tab="paid">付費會員（' + summary.paid + '）</button>' +
        '<button type="button" class="admin-member-tab' + (activeTab === 'expiring' ? ' is-active' : '') + '" data-admin-tab="expiring">即將到期（' + (summary.expiring || 0) + '）</button>' +
        '<button type="button" class="admin-member-tab' + (activeTab === 'pending' ? ' is-active' : '') + '" data-admin-tab="pending">待審核（' + summary.pending + '）</button>' +
        '<button type="button" class="admin-member-tab' + (activeTab === 'admins' ? ' is-active' : '') + '" data-admin-tab="admins">管理員（' + summary.admins + '）</button>' +
        '<button type="button" class="admin-member-tab' + (activeTab === 'groups' ? ' is-active' : '') + '" data-admin-tab="groups">會員群組（' + (groupCount || 0) + '）</button>' +
      '</div>'
    )
  }

  function filterMemberGroupPickerUsers(users) {
    return (users || []).filter(function (u) {
      if (u.role !== 'user') return false
      if (u.status === 'pending' || u.status === 'rejected') return false
      return true
    })
  }

  function memberGroupStatusLabel(user) {
    if (user.membershipActive) return '付費'
    if (user.status === 'approved') return '免費'
    return user.status || '—'
  }

  function renderMemberGroupsTable(groups) {
    if (!groups.length) {
      return (
        '<table class="admin-member-table">' +
          '<thead><tr><th>群組名稱</th><th>人數</th><th>更新時間</th><th>操作</th></tr></thead>' +
          '<tbody><tr><td colspan="4" class="admin-empty">尚無會員群組，請按「建立群組」新增。</td></tr></tbody>' +
        '</table>'
      )
    }
    const rows = groups
      .map(function (g) {
        return (
          '<tr>' +
            '<td>' + escapeAdminHtml(g.name) + '</td>' +
            '<td>' + Number(g.memberCount || 0) + '</td>' +
            '<td>' + new Date(g.updatedAt).toLocaleString('zh-TW') + '</td>' +
            '<td><div class="admin-actions">' +
              '<button type="button" data-edit-member-group="' + g.id + '" data-name="' + escapeAdminHtml(g.name) + '">編輯</button>' +
              '<button type="button" class="danger" data-delete-member-group="' + g.id + '" data-name="' + escapeAdminHtml(g.name) + '">刪除</button>' +
            '</div></td>' +
          '</tr>'
        )
      })
      .join('')
    return (
      '<table class="admin-member-table">' +
        '<thead><tr><th>群組名稱</th><th>人數</th><th>更新時間</th><th>操作</th></tr></thead>' +
        '<tbody>' + rows + '</tbody>' +
      '</table>'
    )
  }

  function showMemberGroupEditorModal(options) {
    const existing = document.getElementById('memberGroupEditorModal')
    if (existing) existing.remove()

    const groupId = options && options.groupId ? Number(options.groupId) : null
    const initialName = (options && options.name) || ''
    const selectedIds = new Set(
      ((options && options.memberUserIds) || []).map(function (id) { return Number(id) }),
    )
    const pickerUsers = filterMemberGroupPickerUsers(options && options.users)

    const modal = document.createElement('div')
    modal.id = 'memberGroupEditorModal'
    modal.className = 'password-modal'
    modal.innerHTML =
      '<div class="password-modal-card chart-share-modal-card" style="max-width:520px">' +
        '<h3>' + (groupId ? '編輯會員群組' : '建立會員群組') + '</h3>' +
        '<p class="auth-note">群組供命盤資料庫「分享資料夾 → 會員群組」使用。</p>' +
        '<label>群組名稱<input type="text" id="memberGroupNameInput" maxlength="40" value="' +
          escapeAdminHtml(initialName) + '" placeholder="例如：21梯流年班"></label>' +
        '<input type="search" id="memberGroupMemberSearch" class="chart-share-member-search" placeholder="搜尋姓名或 Email…" autocomplete="off" />' +
        '<div id="memberGroupMemberList" class="chart-share-member-list" role="group" aria-label="選擇群組成員"></div>' +
        '<div class="auth-error" id="memberGroupEditorError" hidden></div>' +
        '<div class="password-modal-actions">' +
          '<button type="button" class="secondary" id="memberGroupEditorCancel">取消</button>' +
          '<button type="button" class="primary" id="memberGroupEditorSave">儲存</button>' +
        '</div>' +
      '</div>'

    document.body.appendChild(modal)

    function renderPicker(query) {
      const listEl = document.getElementById('memberGroupMemberList')
      if (!listEl) return
      const q = String(query || '').trim().toLowerCase()
      const rows = pickerUsers.filter(function (u) {
        if (!q) return true
        return (
          String(u.name || '').toLowerCase().includes(q) ||
          String(u.email || '').toLowerCase().includes(q)
        )
      })
      if (!rows.length) {
        listEl.innerHTML =
          '<div class="chart-share-empty">' +
          (q ? '找不到符合的會員' : '沒有可加入的會員') +
          '</div>'
        return
      }
      listEl.innerHTML = rows
        .map(function (u) {
          const checked = selectedIds.has(Number(u.id)) ? ' checked' : ''
          return (
            '<label class="chart-share-member-row">' +
              '<input type="checkbox" name="memberGroupMember" value="' +
                escapeAdminHtml(String(u.id)) + '"' + checked + ' />' +
              '<span class="chart-share-member-main">' +
                '<span class="chart-share-member-name">' + escapeAdminHtml(u.name || '—') + '</span>' +
                '<span class="chart-share-member-email">' + escapeAdminHtml(u.email || '') + '</span>' +
              '</span>' +
              '<span class="chart-share-member-tag">' + escapeAdminHtml(memberGroupStatusLabel(u)) + '</span>' +
            '</label>'
          )
        })
        .join('')
    }

    renderPicker('')

    document.getElementById('memberGroupEditorCancel').addEventListener('click', function () {
      modal.remove()
    })
    document.getElementById('memberGroupMemberSearch').addEventListener('input', function (e) {
      const boxes = document.querySelectorAll('#memberGroupMemberList input[name="memberGroupMember"]')
      boxes.forEach(function (el) {
        const id = Number(el.value)
        if (el.checked) selectedIds.add(id)
        else selectedIds.delete(id)
      })
      renderPicker(e.target.value)
    })
    document.getElementById('memberGroupMemberList').addEventListener('change', function (e) {
      if (!e.target || e.target.name !== 'memberGroupMember') return
      const id = Number(e.target.value)
      if (e.target.checked) selectedIds.add(id)
      else selectedIds.delete(id)
    })
    document.getElementById('memberGroupEditorSave').addEventListener('click', async function () {
      const errorEl = document.getElementById('memberGroupEditorError')
      const nameInput = document.getElementById('memberGroupNameInput')
      const name = nameInput ? String(nameInput.value || '').trim() : ''
      if (errorEl) {
        errorEl.hidden = true
        errorEl.textContent = ''
      }
      if (!name) {
        if (errorEl) {
          errorEl.textContent = '請輸入群組名稱'
          errorEl.hidden = false
        }
        return
      }
      const boxes = document.querySelectorAll('#memberGroupMemberList input[name="memberGroupMember"]')
      boxes.forEach(function (el) {
        const id = Number(el.value)
        if (el.checked) selectedIds.add(id)
        else selectedIds.delete(id)
      })
      const adminPin = promptAdminPin()
      if (!adminPin) return
      const body = {
        name: name,
        memberUserIds: Array.from(selectedIds),
        adminPin: adminPin,
      }
      try {
        if (groupId) {
          await auth.api('/api/admin/member-groups/' + groupId, {
            method: 'PATCH',
            body: JSON.stringify(body),
          })
          alert('已更新會員群組')
        } else {
          await auth.api('/api/admin/member-groups', {
            method: 'POST',
            body: JSON.stringify(body),
          })
          alert('已建立會員群組')
        }
        modal.remove()
        await renderAdminPanel('groups')
      } catch (err) {
        if (errorEl) {
          errorEl.textContent = err.message || '儲存失敗'
          errorEl.hidden = false
        }
      }
    })
  }

  async function openCreateMemberGroupModal(users) {
    showMemberGroupEditorModal({ users: users || [] })
  }

  async function openEditMemberGroupModal(groupId, users) {
    const data = await auth.api('/api/admin/member-groups/' + groupId)
    const group = data.group
    showMemberGroupEditorModal({
      groupId: group.id,
      name: group.name,
      memberUserIds: (group.members || []).map(function (m) { return m.userId }),
      users: users || [],
    })
  }

  async function deleteMemberGroupById(groupId, name) {
    if (!confirm('確定刪除會員群組「' + name + '」？\n不會刪除已分享出去的命盤。')) return
    const adminPin = promptAdminPin()
    if (!adminPin) return
    await auth.api('/api/admin/member-groups/' + groupId, {
      method: 'DELETE',
      body: JSON.stringify({ adminPin: adminPin }),
    })
    alert('已刪除會員群組')
    await renderAdminPanel('groups')
  }

  function bindMemberGroupEvents(panel, users) {
    const createBtn = document.getElementById('createMemberGroupBtn')
    if (createBtn) {
      createBtn.addEventListener('click', function () {
        openCreateMemberGroupModal(users)
      })
    }
    panel.querySelectorAll('[data-edit-member-group]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        try {
          await openEditMemberGroupModal(btn.dataset.editMemberGroup, users)
        } catch (err) {
          alert(err.message)
        }
      })
    })
    panel.querySelectorAll('[data-delete-member-group]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        try {
          await deleteMemberGroupById(btn.dataset.deleteMemberGroup, btn.dataset.name || '此群組')
        } catch (err) {
          alert(err.message)
        }
      })
    })
  }

  function renderAdminMemberRows(tab, members) {
    if (!members.length) {
      const emptyMsg =
        tab === 'free'
          ? '目前沒有免費會員'
          : tab === 'paid'
            ? '目前沒有付費會員'
            : tab === 'expiring'
              ? '30 天內沒有即將到期的付費會員'
            : tab === 'pending'
              ? '目前沒有待審核會員'
              : '尚無其他管理員'
      const colspan =
        tab === 'expiring' ? 10 : tab === 'paid' ? 9 : tab === 'admins' ? 6 : 8
      return '<tr><td colspan="' + colspan + '" class="admin-empty">' + emptyMsg + '</td></tr>'
    }

    return members
      .map(function (user) {
        const courseCell =
          user.role === 'admin'
            ? '—'
            : user.starDrawEnabled
              ? '已開通'
              : user.starDrawRequestPending
                ? '申請中'
                : '未開通'
        const birthCell = user.birthDateTime || '—'
        const tierLabel = user.memberTierLabel || auth.memberTierDetailedLabel(user)

        if (tab === 'paid' || tab === 'expiring') {
          const daysLeft =
            user.daysUntilExpiry != null ? user.daysUntilExpiry + ' 天' : '—'
          return (
            '<tr>' +
              '<td>' + user.name + '</td>' +
              '<td>' + user.phone + '</td>' +
              '<td>' + user.email + '</td>' +
              '<td>' + birthCell + '</td>' +
              '<td>' + (user.membershipPlanLabel || '付費會員') + '</td>' +
              '<td>' + auth.formatMembershipExpiry(user.membershipExpiresAt) + '</td>' +
              (tab === 'expiring' ? '<td>' + daysLeft + '</td>' : '') +
              '<td>' + courseCell + '</td>' +
              '<td>' + new Date(user.createdAt).toLocaleString('zh-TW') + '</td>' +
              '<td>' + renderUserActions(user) + '</td>' +
            '</tr>'
          )
        }

        if (tab === 'admins') {
          return (
            '<tr>' +
              '<td>' + user.name + '</td>' +
              '<td>' + user.phone + '</td>' +
              '<td>' + user.email + '</td>' +
              '<td>' + (auth.adminRoleLabel(user) || '管理員') + '</td>' +
              '<td>' + new Date(user.createdAt).toLocaleString('zh-TW') + '</td>' +
              '<td>' + renderUserActions(user) + '</td>' +
            '</tr>'
          )
        }

        return (
          '<tr>' +
            '<td>' + user.name + '</td>' +
            '<td>' + user.phone + '</td>' +
            '<td>' + user.email + '</td>' +
            '<td>' + birthCell + '</td>' +
            '<td>' + tierLabel + '</td>' +
            '<td>' + courseCell + '</td>' +
            '<td>' + new Date(user.createdAt).toLocaleString('zh-TW') + '</td>' +
            '<td>' + renderUserActions(user) + '</td>' +
          '</tr>'
        )
      })
      .join('')
  }

  function renderAdminMemberTable(tab, members) {
    if (tab === 'paid') {
      return (
        '<table class="admin-member-table">' +
          '<thead><tr><th>姓名</th><th>電話</th><th>Email</th><th>出生資料</th><th>訂閱方案</th><th>有效至</th><th>神牌</th><th>註冊時間</th><th>操作</th></tr></thead>' +
          '<tbody>' + renderAdminMemberRows(tab, members) + '</tbody>' +
        '</table>'
      )
    }

    if (tab === 'expiring') {
      return (
        '<table class="admin-member-table">' +
          '<thead><tr><th>姓名</th><th>電話</th><th>Email</th><th>出生資料</th><th>訂閱方案</th><th>有效至</th><th>剩餘天數</th><th>神牌</th><th>註冊時間</th><th>操作</th></tr></thead>' +
          '<tbody>' + renderAdminMemberRows(tab, members) + '</tbody>' +
        '</table>'
      )
    }

    if (tab === 'admins') {
      return (
        '<table class="admin-member-table">' +
          '<thead><tr><th>姓名</th><th>電話</th><th>Email</th><th>角色</th><th>建立時間</th><th>操作</th></tr></thead>' +
          '<tbody>' + renderAdminMemberRows(tab, members) + '</tbody>' +
        '</table>'
      )
    }

    return (
      '<table class="admin-member-table">' +
        '<thead><tr><th>姓名</th><th>電話</th><th>Email</th><th>出生資料</th><th>會員類型</th><th>神牌</th><th>註冊時間</th><th>操作</th></tr></thead>' +
        '<tbody>' + renderAdminMemberRows(tab, members) + '</tbody>' +
      '</table>'
    )
  }

  function adminTabDescription(tab) {
    if (tab === 'free') {
      return '註冊即列入免費會員資料庫，可使用本命命盤並唯讀同步老師分享資料夾；可用「每日5次／恢復3次」與「可存10筆／取消可存」調整指定會員權限。線上訂閱或管理員手動開通後，會移至付費會員。'
    }
    if (tab === 'paid') {
      return '付費訂閱中的會員，可完整使用大限流年、列印儲存等功能；線下付款可由管理員按「延長付費」加期。'
    }
    if (tab === 'expiring') {
      return '30 天內即將到期的付費會員，建議主動聯絡續費。'
    }
    if (tab === 'pending') {
      return '尚未審核通過的申請（若仍使用人工審核流程）。'
    }
    if (tab === 'groups') {
      return '由管理員維護的會員群組。命盤資料庫分享資料夾時可選擇這些群組，一次分享給整組成員。'
    }
    return '系統管理員帳號。'
  }

  function renderTrustedDevicesSection(deviceData) {
    const devices = deviceData.devices || []
    const maxPerAdmin = deviceData.maxPerAdmin || 3
    const canManageAll = Boolean(deviceData.canManageAll)
    const rows = devices.length
      ? devices.map(function (device) {
          const label = device.label || '（未命名）'
          const lastUsed = device.lastUsedAt
            ? new Date(device.lastUsedAt).toLocaleString('zh-TW')
            : '—'
          return (
            '<tr>' +
              (canManageAll
                ? '<td>' + escapeAdminHtml(device.userName) + '<br><span class="admin-device-email">' + escapeAdminHtml(device.userEmail) + '</span></td>'
                : '') +
              '<td>' + escapeAdminHtml(label) + '</td>' +
              '<td>' + lastUsed + '</td>' +
              '<td><button type="button" class="danger" data-revoke-device="' + device.id + '" data-label="' + escapeAdminHtml(label) + '">撤銷</button></td>' +
            '</tr>'
          )
        }).join('')
      : '<tr><td colspan="' + (canManageAll ? 4 : 3) + '" class="admin-empty">目前沒有信任裝置</td></tr>'

    return (
      '<div class="admin-trusted-devices">' +
        '<h3>信任裝置（免密碼登入）</h3>' +
        '<p class="admin-member-note">每位管理員最多 ' + maxPerAdmin + ' 台。首次以密碼登入並勾選「信任此手機」即可綁定；撤銷後該手機需重新輸入密碼。</p>' +
        '<div class="admin-table-wrap">' +
          '<table class="admin-member-table">' +
            '<thead><tr>' +
              (canManageAll ? '<th>管理員</th>' : '') +
              '<th>裝置名稱</th><th>最近使用</th><th>操作</th>' +
            '</tr></thead>' +
            '<tbody>' + rows + '</tbody>' +
          '</table>' +
        '</div>' +
      '</div>'
    )
  }

  function bindTrustedDeviceEvents(panel) {
    panel.querySelectorAll('[data-revoke-device]').forEach(function (btn) {
      btn.addEventListener('click', async function () {
        const id = btn.dataset.revokeDevice
        const label = btn.dataset.label || '此裝置'
        if (!confirm('確定要撤銷「' + label + '」的信任登入？')) return
        try {
          await auth.api('/api/admin/trusted-devices/' + id, { method: 'DELETE' })
          alert('已撤銷信任裝置')
          renderAdminPanel()
        } catch (err) {
          alert(err.message)
        }
      })
    })
  }

  async function renderAdminPanel(tab) {
    if (tab) adminMemberTab = tab
    const panel = document.getElementById('adminPanel')
    if (!panel) return

    setView('admin')
    panel.innerHTML = '<div class="auth-card"><p>載入中…</p></div>'

    try {
      const isGroupsTab = adminMemberTab === 'groups'
      const fetches = [
        isGroupsTab
          ? auth.api('/api/admin/members/summary')
          : auth.api('/api/admin/members/' + adminMemberTab),
        auth.api('/api/admin/audit-logs?limit=20'),
        auth.api('/api/admin/trusted-devices'),
        auth.api('/api/admin/member-groups'),
      ]
      if (isGroupsTab) fetches.push(auth.api('/api/admin/users'))
      const results = await Promise.all(fetches)
      const data = results[0]
      const auditData = results[1]
      const deviceData = results[2]
      const groupsData = results[3]
      const usersData = isGroupsTab ? results[4] : null

      const summary = data.summary || { free: 0, paid: 0, expiring: 0, pending: 0, admins: 0 }
      const members = data.members || []
      const groups = (groupsData && groupsData.groups) || []
      const pickerUsers = (usersData && usersData.users) || []
      const auditLogs = auditData.logs || []
      const tabTitle =
        adminMemberTab === 'free'
          ? '免費會員資料庫'
          : adminMemberTab === 'paid'
            ? '付費會員資料庫'
            : adminMemberTab === 'expiring'
              ? '即將到期會員'
            : adminMemberTab === 'pending'
              ? '待審核會員'
            : adminMemberTab === 'groups'
              ? '會員群組'
              : '管理員'
      const countLabel = isGroupsTab ? groups.length : members.length
      const expiringAlert =
        summary.expiring > 0 && adminMemberTab !== 'expiring'
          ? '<p class="admin-member-alert">有 <strong>' + summary.expiring + '</strong> 位付費會員將在 30 天內到期。<button type="button" class="secondary" data-admin-tab="expiring">查看即將到期</button></p>'
          : ''
      const groupsToolbar = isGroupsTab
        ? '<div class="admin-member-header" style="margin:0 0 12px;justify-content:flex-start">' +
            '<button type="button" class="primary" id="createMemberGroupBtn">建立群組</button>' +
          '</div>'
        : ''
      const mainTable = isGroupsTab
        ? renderMemberGroupsTable(groups)
        : renderAdminMemberTable(adminMemberTab, members)

      panel.innerHTML =
        '<div id="adminPanelInner" class="admin-member-db">' +
          '<div class="admin-member-header">' +
            '<div>' +
              '<h2>會員資料庫</h2>' +
              '<p class="admin-member-subtitle">' + tabTitle + ' · 共 ' + countLabel + ' 筆</p>' +
            '</div>' +
            '<button type="button" id="backToAppBtn">返回排盤</button>' +
          '</div>' +
          renderAdminMemberTabs(summary, adminMemberTab, groups.length) +
          expiringAlert +
          '<p class="admin-member-note">' + adminTabDescription(adminMemberTab) + '</p>' +
          groupsToolbar +
          '<div class="admin-table-wrap">' + mainTable + '</div>' +
          renderTrustedDevicesSection(deviceData) +
          '<div class="admin-audit-section">' +
            '<h3>最近操作紀錄</h3>' +
            renderAuditLogs(auditLogs) +
          '</div>' +
        '</div>'

      bindAdminPanelEvents(panel)
      bindTrustedDeviceEvents(panel)
      if (isGroupsTab) bindMemberGroupEvents(panel, pickerUsers)
    } catch (err) {
      panel.innerHTML = '<div class="auth-card auth-error">' + err.message + '</div>'
    }
  }

  async function loadAdminChartAndShow(userId, chartId) {
    const data = await auth.api('/api/admin/users/' + userId + '/charts/' + chartId)
    enterApp(currentUser)
    if (typeof window.loadSavedChartPayload === 'function') {
      window.loadSavedChartPayload(data.chart.payload)
    } else {
      alert('排盤功能尚未就緒，請重新整理頁面後再試')
    }
  }

  async function loadAdminBirthChartAndShow(userId) {
    const data = await auth.api('/api/admin/users/' + userId + '/birth-chart')
    enterApp(currentUser)
    if (typeof window.loadSavedChartPayload === 'function') {
      window.loadSavedChartPayload(data.chart.payload)
    } else {
      alert('排盤功能尚未就緒，請重新整理頁面後再試')
    }
  }

  async function renderUserChartsPanel(userId, userName) {
    const panel = document.getElementById('adminPanel')
    if (!panel) return

    setView('admin')
    panel.innerHTML = '<div class="auth-card"><p>載入中…</p></div>'

    let registrationChart = null
    try {
      const birthData = await auth.api('/api/admin/users/' + userId + '/birth-chart')
      registrationChart = birthData.chart
    } catch (_err) {
      registrationChart = null
    }

    async function loadCharts(search) {
      adminChartSearchQuery = search || ''
      const q = adminChartSearchQuery.trim() ? '?q=' + encodeURIComponent(adminChartSearchQuery.trim()) : ''
      const data = await auth.api('/api/admin/users/' + userId + '/charts' + q)
      const charts = data.charts || []
      const statusText = adminChartSearchQuery.trim()
        ? (charts.length
          ? '搜尋「' + adminChartSearchQuery.trim() + '」共 ' + charts.length + ' 筆'
          : '搜尋「' + adminChartSearchQuery.trim() + '」找不到符合的命盤')
        : (charts.length ? '共 ' + charts.length + ' 筆已存命盤' : '尚無已存命盤')

      const regSection = registrationChart
        ? (
          '<div class="admin-birth-chart-section">' +
            '<h3>註冊出生資料（本命）</h3>' +
            '<table>' +
              '<thead><tr><th>姓名</th><th>性別</th><th>出生年月日時</th><th>操作</th></tr></thead>' +
              '<tbody><tr>' +
                '<td>' + registrationChart.subjectName + '</td>' +
                '<td>' + registrationChart.gender + '</td>' +
                '<td>' + (registrationChart.birthDateTime || registrationChart.payload.bazi) + '</td>' +
                '<td><button type="button" id="loadRegistrationBirthChart">提取命盤</button></td>' +
              '</tr></tbody>' +
            '</table>' +
          '</div>'
        )
        : (
          '<div class="admin-birth-chart-section admin-birth-chart-empty">' +
            '<p style="color:#888;font-size:14px;margin:0 0 12px;">此會員尚未登記出生資料（舊帳號可能未填寫）</p>' +
          '</div>'
        )

      const rows = charts.length
        ? charts.map(function (chart) {
            return (
              '<tr>' +
                '<td>' + chart.subjectName + '</td>' +
                '<td>' + chart.gender + '</td>' +
                '<td>' + (chart.birthDateTime || chart.bazi) + '</td>' +
                '<td>' + new Date(chart.createdAt).toLocaleString('zh-TW') + '</td>' +
                '<td><button type="button" data-load-admin-chart="' + chart.id + '">提取命盤</button></td>' +
              '</tr>'
            )
          }).join('')
        : '<tr><td colspan="5" style="text-align:center;color:#888;">' +
            (adminChartSearchQuery.trim() ? '找不到符合的命盤' : '尚無已存命盤') +
          '</td></tr>'

      panel.innerHTML =
        '<div id="adminPanelInner">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">' +
            '<h2>「' + userName + '」的命盤</h2>' +
            '<button type="button" id="backToAdminBtn">返回會員資料庫</button>' +
          '</div>' +
          regSection +
          '<h3 style="margin:16px 0 8px;font-size:16px;">已存命盤</h3>' +
          '<div style="display:flex;gap:8px;margin-bottom:8px;">' +
            '<input type="search" id="adminChartSearch" placeholder="搜尋姓名或電話…" style="flex:1;padding:8px;font-family:inherit;" />' +
            '<button type="button" id="adminChartSearchBtn" style="padding:8px 14px;">搜尋</button>' +
          '</div>' +
          '<div id="adminChartSearchStatus" style="font-size:12px;color:#666;margin-bottom:12px;">' + statusText + '</div>' +
          '<table>' +
            '<thead><tr><th>姓名</th><th>性別</th><th>出生年月日時</th><th>儲存時間</th><th>操作</th></tr></thead>' +
            '<tbody>' + rows + '</tbody>' +
          '</table>' +
        '</div>'

      document.getElementById('backToAdminBtn').addEventListener('click', function () {
        renderAdminPanel()
      })

      const regBtn = document.getElementById('loadRegistrationBirthChart')
      if (regBtn) {
        regBtn.addEventListener('click', async function () {
          try {
            await loadAdminBirthChartAndShow(userId)
          } catch (err) {
            alert(err.message)
          }
        })
      }

      document.getElementById('adminChartSearchBtn').addEventListener('click', function () {
        loadCharts(document.getElementById('adminChartSearch').value || '')
      })

      const searchInput = document.getElementById('adminChartSearch')
      if (searchInput) {
        searchInput.value = adminChartSearchQuery
        searchInput.addEventListener('keydown', function (e) {
          if (e.key === 'Enter') {
            e.preventDefault()
            loadCharts(e.target.value || '')
          }
        })
      }

      panel.querySelectorAll('[data-load-admin-chart]').forEach(function (btn) {
        btn.addEventListener('click', async function () {
          try {
            await loadAdminChartAndShow(userId, btn.dataset.loadAdminChart)
          } catch (err) {
            alert(err.message)
          }
        })
      })
    }

    try {
      await loadCharts('')
    } catch (err) {
      panel.innerHTML = '<div class="auth-card auth-error">' + err.message + '</div>'
    }
  }

  function canUseStarDraw(user) {
    return user.role === 'admin' || user.starDrawEnabled
  }

  function isPremiumMember(user) {
    return user.role === 'admin' || user.membershipActive
  }

  function isApprovedMember(user) {
    if (!user) return false
    if (user.role === 'admin') return true
    return user.status === 'approved'
  }

  function canSaveOwnCharts(user) {
    if (!user) return false
    if (isPremiumMember(user)) return true
    return Number(user.savedChartLimit) > 0
  }

  function updateMemberFeatures(user) {
    const premium = isPremiumMember(user)
    const approved = isApprovedMember(user)
    const canSave = canSaveOwnCharts(user)
    const starDrawBtn = document.getElementById('starDrawBtn')
    const saveChartBtn = document.getElementById('saveChartBtn')
    const printChartBtn = document.getElementById('printChartBtn')
    const chartDbBtn = document.getElementById('chartDbBtn')
    const chartWhiteboardBtn = document.getElementById('chartWhiteboardBtn')

    window.ZiweiMember = {
      currentUser: user,
      isPremium: function () {
        return isPremiumMember(window.ZiweiMember.currentUser)
      },
      isApproved: function () {
        return isApprovedMember(window.ZiweiMember.currentUser)
      },
      canSaveCharts: function () {
        return canSaveOwnCharts(window.ZiweiMember.currentUser)
      },
      requirePremium: function (featureName) {
        if (isPremiumMember(window.ZiweiMember.currentUser)) return true
        alert((featureName || '此功能') + '需訂閱付費會員，請在左側選擇方案升級')
        return false
      },
      requireApproved: function (featureName) {
        if (isApprovedMember(window.ZiweiMember.currentUser)) return true
        alert((featureName || '此功能') + '需先完成會員開通')
        return false
      },
      requireSaveCharts: function (featureName) {
        if (canSaveOwnCharts(window.ZiweiMember.currentUser)) return true
        alert((featureName || '此功能') + '需訂閱付費會員，請在左側選擇方案升級')
        return false
      },
    }

    function requireUpgrade(featureName) {
      return window.ZiweiMember.requirePremium(featureName)
    }

    ;[printChartBtn, starDrawBtn].forEach(function (btn) {
      if (!btn) return
      btn.disabled = false
      btn.classList.toggle('member-feature-locked', !premium)
      btn.title = premium ? '' : '付費會員專屬功能，請升級訂閱'
    })

    if (saveChartBtn) {
      saveChartBtn.disabled = false
      saveChartBtn.classList.toggle('member-feature-locked', !canSave)
      saveChartBtn.title = canSave
        ? premium
          ? ''
          : '指定免費會員可儲存自己的命盤（最多 10 筆；老師分享不計入）'
        : '付費會員專屬功能，請升級訂閱'
    }

    if (chartDbBtn) {
      chartDbBtn.disabled = false
      chartDbBtn.classList.toggle('member-feature-locked', !approved)
      chartDbBtn.title = approved
        ? premium
          ? ''
          : canSave
            ? '可儲存自己的命盤（最多 10 筆），並唯讀同步老師分享資料夾'
            : '免費會員可唯讀查看老師分享的資料夾並同步'
        : '請先完成會員開通'
    }

    if (printChartBtn) {
      printChartBtn.onclick = function () {
        if (!requireUpgrade('列印功能')) return
        const view = document.getElementById('chartView')
        if (!view || view.querySelector('.chart-placeholder') || view.querySelector('.error-box')) {
          alert('請先完成排盤後再列印')
          return
        }
        window.print()
      }
    }

    if (saveChartBtn) {
      saveChartBtn.onclick = async function () {
        if (!window.ZiweiMember.requireSaveCharts('儲存命盤')) return
        if (typeof window.saveCurrentChartAction !== 'function') {
          alert('排盤程式尚未就緒，請重新整理頁面')
          return
        }
        try {
          await window.saveCurrentChartAction()
        } catch (err) {
          alert(err.message || '儲存失敗')
        }
      }
    }

    if (chartDbBtn) {
      chartDbBtn.onclick = function () {
        if (!window.ZiweiMember.requireApproved('命盤資料庫')) return
        if (typeof window.showChartDatabaseAction !== 'function') {
          alert('排盤程式尚未就緒，請重新整理頁面')
          return
        }
        window.showChartDatabaseAction()
      }
    }

    if (chartWhiteboardBtn) {
      const showWhiteboard = auth.isAdminUser(user)
      chartWhiteboardBtn.classList.toggle('is-visible', showWhiteboard)
      chartWhiteboardBtn.hidden = !showWhiteboard
      if (showWhiteboard) {
        chartWhiteboardBtn.onclick = function () {
          if (typeof window.toggleChartWhiteboard !== 'function') {
            alert('電子白板模組尚未載入，請重新整理頁面')
            return
          }
          window.toggleChartWhiteboard()
        }
      } else {
        chartWhiteboardBtn.onclick = null
        if (typeof window.toggleChartWhiteboard === 'function') {
          window.toggleChartWhiteboard(false)
        }
      }
    }

    if (starDrawBtn) {
      starDrawBtn.onclick = function () {
        if (!isPremiumMember(window.ZiweiMember.currentUser)) {
          alert('神牌屬於新課程，請聯絡老師洽詢')
          return
        }
        if (canUseStarDraw(user)) {
          location.href = 'star-draw/index.html'
        } else {
          alert('神牌功能尚未開通，請聯絡管理員')
        }
      }
    }

    if (typeof window.applyMemberTierUI === 'function') {
      window.applyMemberTierUI()
    }
  }

  async function enterGuestApp() {
    window.__guestMode = true
    currentUser = null
    document.body.classList.add('guest-mode')
    setView('app')

    const formPanel = document.querySelector('.form-panel')
    if (formPanel) formPanel.hidden = true

    const toolbar = document.getElementById('appToolbar')
    if (toolbar) toolbar.hidden = true

    let guestBar = document.getElementById('guestBar')
    if (!guestBar) {
      guestBar = document.createElement('div')
      guestBar.id = 'guestBar'
      guestBar.className = 'guest-bar'
      guestBar.innerHTML =
        '<span class="guest-bar-text">免費試排 · 資料僅保留於此視窗，關閉後即清除</span>' +
        '<a class="guest-bar-link" href="index.html">註冊／登入</a>' +
        '<a class="guest-bar-link" href="https://rishuntang.com/free-chart.html" target="_blank" rel="noopener noreferrer">重新填寫</a>' +
        '<a class="guest-bar-link" href="https://rishuntang.com/" target="_blank" rel="noopener noreferrer">返回官網</a>'
      const appRoot = document.getElementById('appRoot')
      if (appRoot) appRoot.insertBefore(guestBar, appRoot.firstChild)
    }

    if (typeof window.initChartApp === 'function') window.initChartApp()
    if (typeof window.loadGuestChartPayload === 'function') {
      await window.loadGuestChartPayload()
    }
  }

  async function enterApp(user) {
    currentUser = user
    setView('app')
    updateMemberFeatures(user)

    if (window.ZiweiPayment) {
      window.ZiweiPayment.showPaymentToast()
      user = await window.ZiweiPayment.renderMembershipPanel(user)
      currentUser = user
      updateMemberFeatures(user)
    }

    const bar = document.getElementById('userBar')
    const toolbar = document.getElementById('appToolbar')
    if (toolbar) toolbar.hidden = false
    if (bar) {
      bar.innerHTML =
        '<span class="user-bar-name">' + user.name + '</span>' +
        '<button type="button" id="changePasswordBtn">修改密碼</button>' +
        (user.role === 'admin'
          ? '<button type="button" id="openAdminBtn">會員資料庫</button>' +
            '<a href="bracelet-card/index.html" target="_blank" rel="noopener noreferrer" class="user-bar-link">五行手環</a>'
          : '') +
        '<button type="button" id="logoutBtn">登出</button>'

      document.getElementById('changePasswordBtn').addEventListener('click', showChangePasswordDialog)
      document.getElementById('logoutBtn').addEventListener('click', function () {
        auth.setToken(null)
        auth.redirectToLogin()
      })

      if (user.role === 'admin') {
        document.getElementById('openAdminBtn').addEventListener('click', function () {
          renderAdminPanel()
        })
      }
    }

    if (typeof window.initChartApp === 'function') window.initChartApp()
    updateMemberFeatures(user)

    if (typeof window.loadRegistrationBirthChart === 'function') {
      await window.loadRegistrationBirthChart()
    }
    if (typeof window.applyMemberTierUI === 'function') window.applyMemberTierUI()
    showMembershipExpiryNotice(user)
  }

  function showMembershipExpiryNotice(user) {
    if (!user || user.role === 'admin') return
    const days = auth.daysUntilMembershipExpiry(user)
    if (days != null && days > 0 && days <= 7) {
      alert('您的付費會員將於 ' + days + ' 天後到期，如需續費請聯絡老師。')
    }
  }

  async function boot() {
    if (new URLSearchParams(location.search).get('guest') === '1') {
      await enterGuestApp()
      return
    }

    let token = auth.getToken()
    if (!token && auth.getDeviceToken()) {
      try {
        const deviceData = await auth.tryDeviceLogin()
        if (deviceData && deviceData.token) {
          auth.setToken(deviceData.token)
          token = deviceData.token
        }
      } catch (_err) {
        auth.clearDeviceTrust()
      }
    }

    if (!token) {
      auth.redirectToLogin()
      return
    }

    try {
      const data = await auth.api('/api/auth/me')
      if (data.user.status === 'rejected') {
        auth.setToken(null)
        auth.redirectToLogin()
        return
      }
      await enterApp(data.user)
    } catch (_err) {
      auth.setToken(null)
      auth.redirectToLogin()
    }
  }

  document.addEventListener('DOMContentLoaded', boot)
})()
