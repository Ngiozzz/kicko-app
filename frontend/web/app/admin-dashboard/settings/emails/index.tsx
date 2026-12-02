import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Link } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { emailTemplatesApi, EMAIL_TEMPLATE_LABELS, EmailTemplate, EmailTemplateKey } from '../../../../src/lib/emailTemplatesApi';
import { KickoLoader } from '../../../../src/components/KickoLoader';
import { LinkButton } from '../../../../src/components/ui';

// Admin → Settings → Email templates: every automatic email, grouped by who
// receives it, each showing its subject and whether it's been edited.
// Tournament emails sit in their own group because tournaments are hidden.
// Gone: one long ungrouped list with arrows.

const GROUPS: { title: string; keys: EmailTemplateKey[] }[] = [
  { title: 'To players', keys: ['booking_confirmed', 'booking_cancelled', 'game_reminder', 'review_request', 'split_booking_invite', 'team_invite', 'session_cancelled', 'resplit_topup_owed'] },
  { title: 'To venue owners and managers', keys: ['new_booking', 'payout_paid', 'payout_failed', 'payout_details_missing', 'venue_verified', 'venue_suspended', 'new_review'] },
  { title: 'To Kicko admins', keys: ['venue_submitted'] },
  { title: 'Tournaments (hidden for now)', keys: ['fixture_scheduled', 'tournament_withdrawal'] },
];

// Labels without the "(owner/manager)"-style notes the grouping now covers.
const clean = (label: string) => label.replace(/\s*\((owner\/manager|admin|tournament|organizer|open sessions|resplit)\)\s*$/i, '');

export default function AdminEmailTemplates() {
  const [templates, setTemplates] = useState<EmailTemplate[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    emailTemplatesApi
      .list()
      .then((res) => setTemplates(res.templates))
      .catch((err) => setError(err instanceof Error ? err.message : 'Could not load email templates.'));
  }, []);

  const byKey = new Map((templates ?? []).map((t) => [t.key, t]));
  const grouped = new Set(GROUPS.flatMap((g) => g.keys));
  const others = (templates ?? []).filter((t) => !grouped.has(t.key)).map((t) => t.key);
  const groups = others.length ? [...GROUPS, { title: 'Other', keys: others }] : GROUPS;
  const edited = (templates ?? []).filter((t) => !t.isDefault).length;

  return (
    <View style={styles.page}>
      <Text style={styles.title}>Email templates</Text>
      <Text style={styles.subtitle}>Every email Kicko sends on its own. Untouched ones use the built-in wording.{templates ? ` ${edited} edited.` : ''}</Text>
      <LinkButton href="/admin-dashboard/settings/emails/guide" label="How to write a good one (design guide)" />

      {error ? (
        <Text style={styles.error}>{error}</Text>
      ) : !templates ? (
        <KickoLoader inline />
      ) : (
        groups.map((g) => {
          const items = g.keys.map((k) => byKey.get(k)).filter(Boolean) as EmailTemplate[];
          if (items.length === 0) return null;
          return (
            <View key={g.title} style={styles.group}>
              <Text style={styles.groupTitle}>{g.title}</Text>
              <View style={styles.list}>
                {items.map((t, i) => (
                  <Link key={t.key} href={`/admin-dashboard/settings/emails/${t.key}` as any} asChild>
                    <Pressable style={StyleSheet.flatten([styles.row, i < items.length - 1 && styles.sep])}>
                      <View style={styles.main}>
                        <Text style={styles.rowTitle}>{clean(EMAIL_TEMPLATE_LABELS[t.key] ?? t.key)}</Text>
                        <Text style={styles.rowSub} numberOfLines={1}>
                          {t.subject}
                        </Text>
                      </View>
                      {!t.isDefault && <Text style={styles.edited}>Edited</Text>}
                      <Text style={styles.chev}>›</Text>
                    </Pressable>
                  </Link>
                ))}
              </View>
            </View>
          );
        })
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 760 },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger },
  title: { fontFamily: fonts.serif, fontSize: 28, lineHeight: 34, color: colors.text },
  subtitle: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, marginTop: 2, lineHeight: 18 },
  guide: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.accent, marginTop: 10 },
  group: { marginTop: 22, gap: 8 },
  groupTitle: { fontFamily: fonts.serifMedium, fontSize: 17, color: colors.text },
  list: { borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 14 },
  sep: { borderBottomWidth: 1, borderColor: colors.border },
  main: { flex: 1, minWidth: 0 },
  rowTitle: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  rowSub: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1 },
  edited: { fontFamily: fonts.sansSemiBold, fontSize: 11, color: colors.accentText, backgroundColor: colors.accent, paddingVertical: 2, paddingHorizontal: 8, borderRadius: radius.pill, overflow: 'hidden' },
  chev: { fontSize: 18, color: colors.textSoft },
});
