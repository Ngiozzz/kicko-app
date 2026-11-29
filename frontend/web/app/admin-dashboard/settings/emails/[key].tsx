import { CSSProperties, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Link, useLocalSearchParams } from 'expo-router';
import { colors, fonts, radius, supabase } from '@kicko/shared';
import { Field } from '../../../../src/components/ui';
import { emailTemplatesApi, EMAIL_TEMPLATE_LABELS, EmailTemplate, EmailTemplateKey } from '../../../../src/lib/emailTemplatesApi';
import { useBreadcrumb } from '../../../../src/lib/breadcrumbContext';
import { useIsMobile } from '../../../../src/lib/useIsMobile';
import { MOBILE_TAB_BAR_HEIGHT } from '../../../../src/components/MobileTabBar';
import { KickoLoader } from '../../../../src/components/KickoLoader';

// Admin → Settings → Email templates → one email. Mobile first:
//   - Write | Preview tabs on phones (side by side on wide screens). The old
//     two columns needed ~900px and scrolled sideways on a phone.
//   - Placeholders are chips that drop {{name}} in where the cursor is.
//   - A sticky save bar that says when there are unsaved changes.
//   - Send a test, Images and files, and Reset (behind a confirm) as their
//     own small sections instead of five buttons in a row.
// Everything else works as before: live preview through the real send path,
// image upload, whole-template upload (HTML + its images), banner/footer switch.

const MAX_IMAGE_BYTES = 4 * 1024 * 1024;
const PREVIEW_DEBOUNCE_MS = 500;
const KTZ = 'Africa/Nairobi';

// Storage names are "<key>/<key>_<file>.<ext>": readable, and re-uploading the
// same file for the same template overwrites it instead of piling up copies.
function assetPath(templateKey: string, filename: string): string {
  const dot = filename.lastIndexOf('.');
  const base = dot > 0 ? filename.slice(0, dot) : filename;
  const ext = (dot > 0 ? filename.slice(dot + 1) : 'jpg').toLowerCase();
  const sanitizedBase = base.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'image';
  return `${templateKey}/${templateKey}_${sanitizedBase}.${ext}`;
}

const AUDIENCE: Partial<Record<EmailTemplateKey, string>> = {
  new_booking: 'venue owners and managers',
  payout_paid: 'venue owners',
  payout_failed: 'venue owners',
  payout_details_missing: 'venue owners',
  venue_verified: 'venue owners',
  venue_suspended: 'venue owners',
  new_review: 'venue owners',
  venue_submitted: 'Kicko admins',
  fixture_scheduled: 'tournament teams',
  tournament_withdrawal: 'tournament organisers',
};

export default function AdminEmailTemplateEditor() {
  const { key } = useLocalSearchParams<{ key: EmailTemplateKey }>();
  const isMobile = useIsMobile();

  const [template, setTemplate] = useState<EmailTemplate | null>(null);
  const [subject, setSubject] = useState('');
  const [html, setHtml] = useState('');
  const [useWrapper, setUseWrapper] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<'write' | 'preview'>('write');

  const [previewHtml, setPreviewHtml] = useState<string | null>(null);
  const [previewSubject, setPreviewSubject] = useState<string | null>(null);
  const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const selection = useRef<{ start: number; end: number }>({ start: 0, end: 0 });

  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [testEmail, setTestEmail] = useState('');
  const [testSentTo, setTestSentTo] = useState<string | null>(null);
  const [sendingTest, setSendingTest] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (!key) return;
    emailTemplatesApi
      .list()
      .then((res) => {
        const t = res.templates.find((x) => x.key === key);
        if (!t) return setLoadError('Unknown email template.');
        setTemplate(t);
        setSubject(t.subject);
        setHtml(t.html);
        setUseWrapper(t.useWrapper);
        selection.current = { start: t.html.length, end: t.html.length };
      })
      .catch((err) => setLoadError(err instanceof Error ? err.message : 'Could not load this template.'));
  }, [key]);

  useBreadcrumb(
    template
      ? [
          { label: 'Dashboard', href: '/admin-dashboard' },
          { label: 'Settings', href: '/admin-dashboard/settings' },
          { label: 'Email templates', href: '/admin-dashboard/settings/emails' },
          { label: EMAIL_TEMPLATE_LABELS[template.key] ?? 'Email' },
        ]
      : null,
  );

  // Live preview through the same path a real send uses, a beat after typing stops.
  useEffect(() => {
    if (!key || !template) return;
    if (previewTimer.current) clearTimeout(previewTimer.current);
    previewTimer.current = setTimeout(() => {
      emailTemplatesApi
        .previewDraft(key, subject, html, useWrapper)
        .then((res) => {
          setPreviewSubject(res.subject);
          setPreviewHtml(res.html);
        })
        .catch(() => {
          // A half-typed draft keeps the last good preview on screen.
        });
    }, PREVIEW_DEBOUNCE_MS);
    return () => {
      if (previewTimer.current) clearTimeout(previewTimer.current);
    };
  }, [key, template, subject, html, useWrapper]);

  const dirty = !!template && (subject !== template.subject || html !== template.html || useWrapper !== template.useWrapper);

  function insertVar(v: string) {
    const token = `{{${v}}}`;
    const { start, end } = selection.current;
    const s = Math.min(start, html.length);
    const e = Math.min(end, html.length);
    const next = html.slice(0, s) + token + html.slice(e);
    setHtml(next);
    selection.current = { start: s + token.length, end: s + token.length };
  }

  async function save() {
    if (!key) return;
    setSaving(true);
    setActionError(null);
    setNotice(null);
    try {
      const res = await emailTemplatesApi.update(key, subject, html, useWrapper);
      setTemplate((t) => (t ? { ...t, subject: res.template.subject, html: res.template.html, useWrapper: res.template.useWrapper, updated_at: res.template.updated_at, isDefault: false } : t));
      setNotice('Saved. The next email of this kind uses it.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not save this email.');
    } finally {
      setSaving(false);
    }
  }

  async function reset() {
    if (!key) return;
    setResetting(true);
    setActionError(null);
    try {
      const res = await emailTemplatesApi.reset(key);
      setTemplate((t) => (t ? { ...t, subject: res.template.subject, html: res.template.html, useWrapper: res.template.useWrapper, updated_at: res.template.updated_at, isDefault: true } : t));
      setSubject(res.template.subject);
      setHtml(res.template.html);
      setUseWrapper(res.template.useWrapper);
      setConfirmReset(false);
      setNotice('Back to the built-in wording.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not reset this email.');
    } finally {
      setResetting(false);
    }
  }

  async function sendTest() {
    if (!key) return;
    setSendingTest(true);
    setActionError(null);
    setTestSentTo(null);
    try {
      const res = await emailTemplatesApi.sendTest(key, { subject, html, useWrapper }, testEmail.trim() || undefined);
      setTestSentTo(res.sentTo);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not send a test email.');
    } finally {
      setSendingTest(false);
    }
  }

  function openPreviewInNewTab() {
    if (!previewHtml) return;
    const url = URL.createObjectURL(new Blob([previewHtml], { type: 'text/html' }));
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  function pickImage() {
    if (typeof document === 'undefined' || !key) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      if (file.size > MAX_IMAGE_BYTES) return setActionError('Images must be under 4MB.');
      setActionError(null);
      setUploading(true);
      try {
        const path = assetPath(key, file.name);
        const { error } = await supabase.storage.from('email-assets').upload(path, file, { upsert: true });
        if (error) throw error;
        const { data } = supabase.storage.from('email-assets').getPublicUrl(path);
        const tag = `<img src="${data.publicUrl}" alt="" style="max-width:100%;display:block;margin:12px 0;" />`;
        const { start } = selection.current;
        const at = Math.min(start, html.length);
        setHtml((h) => h.slice(0, at) + tag + h.slice(at));
        setNotice('Image added where your cursor was.');
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Could not upload this image.');
      } finally {
        setUploading(false);
      }
    };
    input.click();
  }

  // A whole design built elsewhere: one .html file plus the images it uses.
  // Images upload under this email's name; <img src="logo.png"> references
  // are matched by filename and rewritten to the hosted address. Replaces
  // the body.
  function pickTemplateBundle() {
    if (typeof document === 'undefined' || !key) return;
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.html,text/html,image/*';
    input.multiple = true;
    input.onchange = async () => {
      const files = Array.from(input.files ?? []);
      if (files.length === 0) return;
      const htmlFiles = files.filter((f) => f.name.toLowerCase().endsWith('.html') || f.type === 'text/html');
      const images = files.filter((f) => !htmlFiles.includes(f));
      if (htmlFiles.length !== 1) return setActionError(htmlFiles.length === 0 ? 'Pick one .html file along with its images.' : 'Pick only one .html file at a time.');
      const big = images.find((f) => f.size > MAX_IMAGE_BYTES);
      if (big) return setActionError(`${big.name} is over 4MB.`);
      setActionError(null);
      setUploading(true);
      try {
        const urlByName = new Map<string, string>();
        for (const img of images) {
          const path = assetPath(key, img.name);
          const { error } = await supabase.storage.from('email-assets').upload(path, img, { upsert: true });
          if (error) throw error;
          urlByName.set(img.name.toLowerCase(), supabase.storage.from('email-assets').getPublicUrl(path).data.publicUrl);
        }
        const raw = await htmlFiles[0].text();
        let matched = 0;
        const rewritten = raw.replace(/(src\s*=\s*["'])([^"']*)(["'])/gi, (whole, pre, src, post) => {
          const url = urlByName.get(src.split('/').pop()?.toLowerCase() ?? '');
          if (!url) return whole;
          matched += 1;
          return `${pre}${url}${post}`;
        });
        setHtml(rewritten);
        // A full HTML document must not sit inside Kicko's frame.
        const full = /<html[\s>]/i.test(raw) || /<!doctype/i.test(raw);
        if (full) setUseWrapper(false);
        setNotice(
          `${images.length ? `Uploaded ${images.length} image${images.length === 1 ? '' : 's'} and linked ${matched}.` : 'Loaded your HTML.'}${full ? ' It’s a full page, so Kicko’s banner and footer were switched off.' : ''} Check the preview, then save.`,
        );
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Could not upload this template.');
      } finally {
        setUploading(false);
      }
    };
    input.click();
  }

  if (loadError) return <Text style={styles.error}>{loadError}</Text>;
  if (!template || !key) {
    return (
      <View style={styles.loading}>
        <KickoLoader inline />
      </View>
    );
  }

  const label = EMAIL_TEMPLATE_LABELS[template.key] ?? template.key;
  const audience = AUDIENCE[template.key] ?? 'players';
  const savedAt = template.updated_at ? new Date(template.updated_at).toLocaleDateString('en-KE', { timeZone: KTZ, day: 'numeric', month: 'short', year: 'numeric' }) : null;
  const showWrite = !isMobile || tab === 'write';
  const showPreview = !isMobile || tab === 'preview';

  const preview = (
    <View style={styles.previewCard}>
      <View style={styles.previewHead}>
        <Text style={styles.previewFrom}>From Kicko &lt;no-reply@kicko-app.co.ke&gt;</Text>
        <Text style={styles.previewSubject}>{previewSubject ?? subject}</Text>
      </View>
      <View style={styles.previewBody}>{previewHtml ? <iframe srcDoc={previewHtml} style={iframeStyle} sandbox="" title="Email preview" /> : <KickoLoader inline />}</View>
      <Text style={styles.hint}>Sample details are filled in for the placeholders.</Text>
      <Pressable onPress={openPreviewInNewTab} disabled={!previewHtml}>
        <Text style={styles.link}>Open full size ›</Text>
      </Pressable>
    </View>
  );

  return (
    <View style={styles.page}>
      <Text style={styles.title}>{label}</Text>
      <Text style={styles.subtitle}>
        Sent to {audience}. {template.isDefault ? 'Using the built-in wording.' : `Edited${savedAt ? ` · saved ${savedAt}` : ''}.`}
      </Text>

      {isMobile && (
        <View style={styles.tabs}>
          {(['write', 'preview'] as const).map((t) => (
            <Pressable key={t} onPress={() => setTab(t)} style={[styles.tab, tab === t && styles.tabOn]} accessibilityRole="tab" accessibilityState={{ selected: tab === t }}>
              <Text style={[styles.tabText, tab === t && styles.tabTextOn]}>{t === 'write' ? 'Write' : 'Preview'}</Text>
            </Pressable>
          ))}
        </View>
      )}

      {notice && <Text style={styles.notice}>{notice}</Text>}
      {actionError && <Text style={styles.errorBox}>{actionError}</Text>}

      <View style={styles.columns}>
        {showWrite && (
          <View style={styles.writeCol}>
            <View style={styles.card}>
              <Field label="Subject" value={subject} onChangeText={setSubject} placeholder="Email subject line" />
              <Text style={styles.label}>Body</Text>
              <TextInput
                value={html}
                onChangeText={setHtml}
                onSelectionChange={(e) => (selection.current = e.nativeEvent.selection)}
                placeholder="<h2>…</h2><p>…</p>"
                placeholderTextColor={colors.textSoft}
                multiline
                numberOfLines={14}
                style={styles.htmlInput}
                autoCapitalize="none"
                autoCorrect={false}
              />
              {template.vars.length > 0 && (
                <>
                  <Text style={[styles.label, styles.labelGap]}>Tap to insert at the cursor</Text>
                  <View style={styles.chips}>
                    {template.vars.map((v) => (
                      <Pressable key={v} onPress={() => insertVar(v)} style={styles.chip}>
                        <Text style={styles.chipText}>{`{{${v}}}`}</Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              )}
              <Pressable style={styles.switchRow} onPress={() => setUseWrapper((w) => !w)} accessibilityRole="switch" accessibilityState={{ checked: useWrapper }}>
                <View style={[styles.track, useWrapper && styles.trackOn]}>
                  <View style={[styles.thumb, useWrapper && styles.thumbOn]} />
                </View>
                <View style={styles.flex}>
                  <Text style={styles.switchLabel}>Kicko banner and footer</Text>
                  <Text style={styles.hint}>{useWrapper ? 'On: the Kicko logo goes above your text and the address line below.' : 'Off: sent exactly as written. Use this for a full custom design.'}</Text>
                </View>
              </Pressable>
            </View>

            <View style={styles.section}>
              <Text style={styles.secTitle}>Send a test</Text>
              <View style={styles.testRow}>
                <TextInput
                  value={testEmail}
                  onChangeText={setTestEmail}
                  placeholder="Your own email if left empty"
                  placeholderTextColor={colors.textSoft}
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  style={styles.testInput}
                />
                <Pressable onPress={sendTest} disabled={sendingTest} style={[styles.ghostBtn, sendingTest && styles.disabled]}>
                  <Text style={styles.ghostBtnText}>{sendingTest ? 'Sending…' : 'Send'}</Text>
                </Pressable>
              </View>
              <Text style={styles.hint}>{testSentTo ? `Sent to ${testSentTo}. It uses what's on screen, saved or not.` : "Sends what's on screen, even if you haven't saved."}</Text>
            </View>

            <View style={styles.section}>
              <Text style={styles.secTitle}>Images and files</Text>
              <View style={styles.list}>
                <Pressable onPress={pickImage} disabled={uploading} style={[styles.row, styles.sep]}>
                  <View style={styles.flex}>
                    <Text style={styles.rowTitle}>{uploading ? 'Uploading…' : 'Add an image'}</Text>
                    <Text style={styles.hint}>Goes in where your cursor is. Under 4MB.</Text>
                  </View>
                  <Text style={styles.chev}>›</Text>
                </Pressable>
                <Pressable onPress={pickTemplateBundle} disabled={uploading} style={styles.row}>
                  <View style={styles.flex}>
                    <Text style={styles.rowTitle}>Upload a finished design</Text>
                    <Text style={styles.hint}>One .html file plus its images. Replaces the body.</Text>
                  </View>
                  <Text style={styles.chev}>›</Text>
                </Pressable>
              </View>
              <Link href="/admin-dashboard/settings/emails/guide" style={styles.link}>
                Design guide ›
              </Link>
            </View>

            {!template.isDefault && (
              <View style={styles.section}>
                <View style={styles.list}>
                  {!confirmReset ? (
                    <Pressable onPress={() => setConfirmReset(true)} style={styles.row}>
                      <View style={styles.flex}>
                        <Text style={[styles.rowTitle, styles.red]}>Go back to the built-in wording</Text>
                        <Text style={styles.hint}>Throws away the edits to this email.</Text>
                      </View>
                      <Text style={styles.chev}>›</Text>
                    </Pressable>
                  ) : (
                    <View style={styles.confirm}>
                      <Text style={styles.hint}>Replace this email with Kicko's built-in wording? Your edits are lost.</Text>
                      <View style={styles.confirmRow}>
                        <Pressable onPress={reset} disabled={resetting} style={[styles.dangerBtn, resetting && styles.disabled]}>
                          <Text style={styles.dangerText}>{resetting ? 'Resetting…' : 'Yes, reset'}</Text>
                        </Pressable>
                        <Pressable onPress={() => setConfirmReset(false)} style={styles.plainBtn}>
                          <Text style={styles.plainText}>Keep my edits</Text>
                        </Pressable>
                      </View>
                    </View>
                  )}
                </View>
              </View>
            )}
          </View>
        )}

        {showPreview && <View style={styles.previewCol}>{preview}</View>}
      </View>

      <View style={[styles.saveBar, { bottom: isMobile ? MOBILE_TAB_BAR_HEIGHT + 14 : 16 }]}>
        <Text style={styles.saveState} numberOfLines={1}>
          {saving ? 'Saving…' : dirty ? 'Unsaved changes' : 'All saved'}
        </Text>
        <Pressable onPress={save} disabled={!dirty || saving} style={[styles.saveBtn, (!dirty || saving) && styles.saveBtnOff]}>
          <Text style={[styles.saveText, (!dirty || saving) && styles.saveTextOff]}>Save</Text>
        </Pressable>
      </View>
    </View>
  );
}

const iframeStyle: CSSProperties = { width: '100%', height: '100%', border: 0, backgroundColor: '#fff' };

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 1100 },
  loading: { paddingVertical: 60, alignItems: 'center' },
  error: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.danger },
  flex: { flex: 1, minWidth: 0 },
  red: { color: colors.danger },
  title: { fontFamily: fonts.serif, fontSize: 26, lineHeight: 32, color: colors.text },
  subtitle: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, marginTop: 2, marginBottom: 14, lineHeight: 18 },
  notice: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.text, backgroundColor: colors.accentSoft, padding: 12, borderRadius: radius.md, overflow: 'hidden', marginBottom: 12, lineHeight: 18 },
  errorBox: { fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.danger, borderWidth: 1, borderColor: colors.danger, padding: 12, borderRadius: radius.md, marginBottom: 12 },

  tabs: { flexDirection: 'row', padding: 4, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, marginBottom: 14 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: radius.pill },
  tabOn: { backgroundColor: colors.accent },
  tabText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.textSoft },
  tabTextOn: { color: colors.accentText },

  columns: { flexDirection: 'row', flexWrap: 'wrap', gap: 20, alignItems: 'flex-start' },
  writeCol: { flexGrow: 1, flexBasis: 360, minWidth: 0, maxWidth: 600 },
  previewCol: { flexGrow: 1, flexBasis: 340, minWidth: 0, maxWidth: 520 },

  card: { padding: 14, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  label: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.text, marginBottom: 6 },
  labelGap: { marginTop: 14 },
  htmlInput: { minHeight: 280, textAlignVertical: 'top', fontFamily: 'monospace' as any, fontSize: 12.5, lineHeight: 18, color: colors.text, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg },
  chipText: { fontFamily: 'monospace' as any, fontSize: 12, color: colors.text },

  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 16 },
  track: { width: 40, height: 24, borderRadius: 12, backgroundColor: colors.border, padding: 2, justifyContent: 'center' },
  trackOn: { backgroundColor: colors.accent },
  thumb: { width: 20, height: 20, borderRadius: 10, backgroundColor: '#fff' },
  thumbOn: { transform: [{ translateX: 16 }] },
  switchLabel: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  hint: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft, lineHeight: 17, marginTop: 2 },

  section: { marginTop: 22, gap: 8 },
  secTitle: { fontFamily: fonts.serifMedium, fontSize: 17, color: colors.text },
  testRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  testInput: { flex: 1, minWidth: 0, fontFamily: fonts.sans, fontSize: 14, color: colors.text, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.pill, paddingVertical: 10, paddingHorizontal: 14 },
  ghostBtn: { borderWidth: 1.5, borderColor: colors.border, borderRadius: radius.pill, paddingVertical: 10, paddingHorizontal: 18 },
  ghostBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },
  disabled: { opacity: 0.5 },

  list: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14 },
  sep: { borderBottomWidth: 1, borderColor: colors.border },
  rowTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  chev: { fontSize: 18, color: colors.textSoft },
  link: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.accent, marginTop: 4 },
  confirm: { padding: 14, gap: 10 },
  confirmRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dangerBtn: { backgroundColor: colors.danger, borderRadius: radius.pill, paddingVertical: 10, paddingHorizontal: 18 },
  dangerText: { fontFamily: fonts.sansBold, fontSize: 13.5, color: '#fff' },
  plainBtn: { paddingVertical: 10, paddingHorizontal: 12 },
  plainText: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.textSoft },

  previewCard: { padding: 12, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: 10 },
  previewHead: { gap: 2 },
  previewFrom: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft },
  previewSubject: { fontFamily: fonts.sansSemiBold, fontSize: 15, color: colors.text },
  previewBody: { height: 520, borderRadius: radius.md, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },

  saveBar: {
    position: 'sticky' as any,
    zIndex: 5,
    marginTop: 24,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    paddingLeft: 16,
    paddingRight: 10,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface2,
    boxShadow: '0 6px 24px rgba(0,0,0,0.35)' as any,
    maxWidth: 600,
  },
  saveState: { flex: 1, fontFamily: fonts.sansSemiBold, fontSize: 13, color: colors.textSoft },
  saveBtn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 11, paddingHorizontal: 22 },
  saveBtnOff: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  saveText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },
  saveTextOff: { color: colors.textSoft },
});
