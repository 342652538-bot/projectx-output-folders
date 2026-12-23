/**
 * dsh-ProjectX 日期输出夹 — browser configuration page.
 *
 * This file is loaded directly by DSH's module loader (no build step). It uses
 * the page's owner-provided ConfigForm snapshot and atomic mutate operation;
 * it never talks to profile files directly.
 */
(function () {
  window.__ModuleLoader__.load({
    id: 'dsh-projectx-output-folders',
    factory(require) {
      const module = { exports: {} }
      const exports = module.exports
      const React = require('react')
      const h = React.createElement

      const name = 'projectx-output-folders-client'
      const inject = ['slots', 'locale', 'configForms']
      const NS = 'projectxOutputFolders'
      const BUNDLE_NAME = 'dsh-projectx-output-folders'
      const CONFIG_NAMESPACE = 'projectx-output-folders'

      const en = {
        title: 'Where finished files go',
        description: 'Each new conversation gets its own folder for final deliverables. Conversation history, scripts, tests, and intermediate files stay in the original workspace.',
        naming: 'Folder naming: YYYYMMDD + projectX, for example 20261222project1. X is the daily sequence number, assigned when the first message of a conversation arrives. Empty folders are not created in advance.',
        rootLabel: 'Root folder for final deliverables',
        rootHint: 'Enter an absolute Windows path, for example E:\\AI work. Leave empty to turn automatic folder creation off. The plugin never creates this root folder just because it is saved.',
        rootPlaceholder: 'e.g. E:\\AI work',
        preview: 'A new conversation on 22 Dec 2026 would deliver to:',
        emptyWarning: 'No root is configured. New conversations will not create folders; sending a message will show a reminder to set one here.',
        save: 'Save',
        saving: 'Saving…',
        saved: 'Saved. New conversations will use this setting; conversations that already have a folder keep it.',
        reset: 'Reset to default',
        resetDone: 'Reset to the default (empty). Automatic folder creation is now off.',
        refused: 'The Host did not accept this change. The form has been refreshed with the current value.',
        failed: 'Could not save: {message}',
        invalid: 'Enter an absolute Windows path, for example E:\\AI work, or leave the field empty.',
        loading: 'Loading settings…',
        unavailable: 'This setting is currently unavailable. Make sure dsh-ProjectX Output Folders is enabled, then reopen this page.',
        readOnly: 'This setting is read-only in the current profile.',
        overridden: 'Saved setting',
        delivery: 'Deliverables are published by the deliver_output tool. It copies only the files or folders you select from the workspace, leaving the originals in place.',
      }

      const zh = {
        title: '成品文件夹位置',
        description: '每个新对话都有自己的成品目录；对话记录、脚本、测试和中间文件仍留在原工作区。',
        naming: '目录命名：日期 + projectX，例如 20261222project1。X 是当天的顺序号，在对话的第一条消息到达时才分配。不会提前创建空文件夹。',
        rootLabel: '成品文件夹的根目录',
        rootHint: '填写 Windows 绝对路径，例如 E:\\AI work。留空可关闭自动建夹。保存此设置本身不会创建根目录。',
        rootPlaceholder: '例如 E:\\AI work',
        preview: '若在 2026年12月22日新建对话，成品将放到：',
        emptyWarning: '尚未配置根目录。新对话不会建文件夹；发送消息时会提示模型让用户在这里设置。',
        save: '保存',
        saving: '保存中…',
        saved: '已保存。之后新建的对话会使用新位置；已有输出目录的对话保持不变。',
        reset: '恢复默认',
        resetDone: '已恢复默认值（空），自动建夹已关闭。',
        refused: 'Host 未接受这次修改，表单已刷新为当前值。',
        failed: '保存失败：{message}',
        invalid: '请输入 Windows 绝对路径（例如 E:\\AI work），或留空关闭自动建夹。',
        loading: '正在读取设置…',
        unavailable: '当前无法使用这项设置。请确认“dsh-ProjectX 日期输出夹”已启用，然后重新打开本页。',
        readOnly: '当前配置方案下该设置为只读。',
        overridden: '已保存设置',
        delivery: '成品通过 deliver_output 工具发布：它只复制你从工作区选中的文件或文件夹，原文件留在原处。',
      }

      const palette = {
        text: 'var(--dsw-alias-label-primary, #1f2328)',
        secondary: 'var(--dsw-alias-label-secondary, #57606a)',
        tertiary: 'var(--dsw-alias-label-tertiary, #6e7781)',
        border: 'var(--dsw-alias-border-l3, rgba(127, 127, 127, 0.3))',
        background: 'var(--dsw-alias-bg-base, #ffffff)',
        error: 'var(--dsw-alias-state-error-primary, #cf222e)',
        ok: 'var(--dsw-alias-state-success-primary, #1a7f37)',
      }

      const styles = {
        root: { display: 'grid', gap: '16px', padding: '18px 20px', color: palette.text, fontSize: '13px', lineHeight: 1.55, border: '1px solid ' + palette.border, borderRadius: '12px', background: palette.background, width: '100%', boxSizing: 'border-box' },
        heading: { margin: 0, fontSize: '15px', fontWeight: 600, color: palette.text },
        copy: { margin: 0, color: palette.secondary },
        small: { margin: 0, color: palette.tertiary, fontSize: '12px' },
        field: { display: 'grid', gap: '7px' },
        label: { fontWeight: 600, color: palette.text },
        hint: { margin: 0, color: palette.secondary, fontSize: '12px' },
        row: { display: 'flex', gap: '8px', alignItems: 'stretch', flexWrap: 'wrap' },
        input: { flex: '1 1 280px', minWidth: 0, boxSizing: 'border-box', padding: '8px 11px', border: '1px solid ' + palette.border, borderRadius: '8px', background: palette.background, color: palette.text, fontFamily: 'inherit', fontSize: '13px', lineHeight: 1.4 },
        primary: { padding: '8px 16px', borderRadius: '8px', border: '1px solid ' + palette.text, background: palette.text, color: palette.background, fontFamily: 'inherit', fontSize: '13px', fontWeight: 600, cursor: 'pointer' },
        secondaryButton: { padding: '8px 12px', borderRadius: '8px', border: '1px solid ' + palette.border, background: 'transparent', color: palette.text, fontFamily: 'inherit', fontSize: '13px', cursor: 'pointer' },
        preview: { padding: '8px 10px', border: '1px solid ' + palette.border, borderRadius: '8px', color: palette.secondary, fontSize: '12px', overflowWrap: 'anywhere' },
        code: { fontFamily: 'ui-monospace, SFMono-Regular, Consolas, monospace', color: palette.text },
        warning: { margin: 0, color: palette.secondary, padding: '8px 10px', borderRadius: '8px', border: '1px dashed ' + palette.border },
        error: { margin: 0, color: palette.error },
        ok: { margin: 0, color: palette.ok },
      }

      function isWindowsAbsolutePath(value) {
        return /^[A-Za-z]:[\\/]/.test(value) || /^\\\\[^\\/]+[\\/][^\\/]+/.test(value)
      }

      function exampleFolder(root) {
        const trimmed = root.replace(/[\\/]+$/, '')
        return trimmed + '\\YYYYMMDDprojectX'
      }

      function messageOf(error) {
        return error && typeof error === 'object' && 'message' in error ? String(error.message) : String(error)
      }

      /**
       * Bundle configuration page. The plugin manager supplies `view` and the
       * locale-bound `t` helper; the Host-backed ConfigForm is injected by
       * `apply` from `ctx.configForms`. Reading the form's external store makes
       * accepted values and failed-write recovery refresh in place.
       */
      function ProjectXConfigPage(props) {
        const [edited, setEdited] = React.useState(null)
        const [busy, setBusy] = React.useState(false)
        const [notice, setNotice] = React.useState(null)
        const inputId = React.useId()
        const hintId = inputId + '-hint'

        const view = props && props.view
        const form = props && props.form
        const t = props && typeof props.t === 'function' ? props.t : (key) => key
        const subscribe = React.useCallback((listener) => form.subscribe(listener), [form])
        const getSnapshot = React.useCallback(() => form.getSnapshot(), [form])
        const state = React.useSyncExternalStore(subscribe, getSnapshot)

        if (view !== 'page') return null

        if (state.status === 'loading') {
          return h('section', { style: styles.root }, h('p', { style: styles.copy }, t('loading')))
        }
        if (state.status === 'unavailable') {
          return h('section', { style: styles.root }, h('p', { style: styles.copy }, t('unavailable')))
        }

        const savedRoot = state.value && typeof state.value.root === 'string' ? state.value.root : ''
        const hasOverride = Boolean(state.user && typeof state.user === 'object' && Object.prototype.hasOwnProperty.call(state.user, 'root'))
        const draft = edited === null ? savedRoot : edited
        const normalized = draft.trim()
        const dirty = normalized !== savedRoot
        const disabled = busy || !state.writable
        const saveDisabled = disabled || !dirty

        const onChange = (event) => {
          setEdited(event.target.value)
          setNotice(null)
        }

        const onSubmit = async (event) => {
          event.preventDefault()
          if (saveDisabled) return
          if (normalized !== '' && !isWindowsAbsolutePath(normalized)) {
            setNotice({ kind: 'error', text: t('invalid') })
            return
          }
          setBusy(true)
          setNotice(null)
          try {
            const accepted = await form.mutate([{ op: 'set', path: ['root'], value: normalized }])
            if (accepted) {
              setEdited(null)
              setNotice({ kind: 'ok', text: t('saved') })
            } else {
              setNotice({ kind: 'error', text: t('refused') })
            }
          } catch (error) {
            setNotice({ kind: 'error', text: t('failed', { message: messageOf(error) }) })
          } finally {
            setBusy(false)
          }
        }

        const onReset = async () => {
          if (disabled) return
          setBusy(true)
          setNotice(null)
          try {
            const accepted = await form.mutate([{ op: 'unset', path: ['root'] }])
            if (accepted) {
              setEdited(null)
              setNotice({ kind: 'ok', text: t('resetDone') })
            } else {
              setNotice({ kind: 'error', text: t('refused') })
            }
          } catch (error) {
            setNotice({ kind: 'error', text: t('failed', { message: messageOf(error) }) })
          } finally {
            setBusy(false)
          }
        }

        return h('section', { style: styles.root, 'aria-labelledby': inputId + '-title' },
          h('div', { style: { display: 'grid', gap: '5px' } },
            h('h3', { id: inputId + '-title', style: styles.heading }, t('title')),
            h('p', { style: styles.copy }, t('description')),
            h('p', { style: styles.small }, t('naming')),
          ),
          h('form', { onSubmit, style: styles.field },
            h('label', { htmlFor: inputId, style: styles.label }, t('rootLabel')),
            h('div', { style: styles.row },
              h('input', {
                id: inputId,
                type: 'text',
                value: draft,
                placeholder: t('rootPlaceholder'),
                spellCheck: false,
                autoComplete: 'off',
                disabled,
                'aria-describedby': hintId,
                'aria-invalid': notice && notice.kind === 'error' ? true : undefined,
                onChange,
                style: styles.input,
              }),
              h('button', { type: 'submit', disabled: saveDisabled, style: { ...styles.primary, opacity: saveDisabled ? 0.5 : 1, cursor: saveDisabled ? 'default' : 'pointer' } }, busy ? t('saving') : t('save')),
              h('button', { type: 'button', disabled: disabled || !hasOverride, onClick: onReset, style: { ...styles.secondaryButton, opacity: disabled || !hasOverride ? 0.5 : 1, cursor: disabled || !hasOverride ? 'default' : 'pointer' } }, t('reset')),
            ),
            h('p', { id: hintId, style: styles.hint }, t('rootHint')),
            notice ? h('p', { role: notice.kind === 'error' ? 'alert' : 'status', style: notice.kind === 'error' ? styles.error : styles.ok }, notice.text) : null,
          ),
          normalized === ''
            ? h('p', { style: styles.warning, role: 'status' }, t('emptyWarning'))
            : h('div', { style: styles.preview }, t('preview') + ' ', h('code', { style: styles.code }, exampleFolder(normalized))),
          h('p', { style: styles.small }, t('delivery')),
          !state.writable ? h('p', { style: styles.error }, t('readOnly')) : null,
        )
      }

      function apply(ctx) {
        ctx.effect(() => ctx.locale.register(NS, { en, zh }))
        const form = ctx.configForms.get(CONFIG_NAMESPACE)
        ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
          name: 'plugins.bundle.config',
          key: BUNDLE_NAME,
          locale: NS,
        }, (props) => h(ProjectXConfigPage, { ...props, form })))
      }

      exports.name = name
      exports.inject = inject
      exports.apply = apply
      return module.exports
    },
  })
})()
