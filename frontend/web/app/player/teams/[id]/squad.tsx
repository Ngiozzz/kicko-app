import { useCallback, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import { teamsApi, teamInviteUrl, TeamDetail, TeamMember } from '../../../../src/lib/teamsApi';
import { SportIcon, Sport } from '../../../../src/components/SportIcon';
import { useBreadcrumb } from '../../../../src/lib/breadcrumbContext';
import { KickoLoader } from '../../../../src/components/KickoLoader';
import { copyToClipboard } from '../../../../src/lib/copyToClipboard';
import { refreshMyTeams } from '../../../../src/lib/useMyTeams';

// Team page (review P8.2–P8.6):
//   1. Who's on the team, with one role label each (no "Captain" + "Member")
//   2. Set up a game with this team (captain and organisers)
//   3. Invite link with Copy / WhatsApp, for friends not on Kicko yet;
//      phone invite kept for people already on it
//   4. Captain: per-member organiser access, hand over captaincy, remove;
//      rename and delete the team. Everyone else: leave.
// Confirmations are inline, never browser dialogs.

function roleLabel(m: TeamMember): string | null {
  if (m.status === 'invited') return 'Invited';
  if (m.role === 'captain') return 'Captain';
  if (m.can_organize) return 'Organiser';
  return null;
}

export default function TeamPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const [data, setData] = useState<TeamDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [openMember, setOpenMember] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | { kind: 'remove' | 'captain'; memberId: string } | { kind: 'leave' | 'delete' }>(null);
  const [copied, setCopied] = useState(false);
  const [showPhone, setShowPhone] = useState(false);
  const [phone, setPhone] = useState('');
  const [phoneMsg, setPhoneMsg] = useState<string | null>(null);
  const [rename, setRename] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setData(await teamsApi.get(id));
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load this team.');
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  useBreadcrumb(data ? [{ label: 'Home', href: '/player' }, { label: 'Teams', href: '/player/teams' }, { label: data.team.name, href: `/player/teams/${data.team.id}` }, { label: 'Squad' }] : null);

  async function run(fn: () => Promise<unknown>, after?: () => void) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      after?.();
      await Promise.all([load(), refreshMyTeams()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (error && !data) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error}</Text>
      </View>
    );
  }
  if (!data || !id) {
    return (
      <View style={styles.center}>
        <KickoLoader inline />
      </View>
    );
  }

  const { team, members, my_membership: me, is_captain: isCaptain, can_organize: canOrganize, invite_token: token } = data;
  const accepted = members.filter((m) => m.status === 'accepted');
  const invited = me.status === 'invited';
  const link = token ? teamInviteUrl(token) : null;
  const shareText = link ? `Join ${team.name} on Kicko so we can book games together: ${link}` : '';
  const sportWord = team.sport ? team.sport.charAt(0).toUpperCase() + team.sport.slice(1) : null;
  const myRole = isCaptain ? "You're the captain" : canOrganize ? "You're an organiser" : invited ? "You've been invited" : "You're a member";
  const sorted = [...members].sort((a, b) => (a.role === 'captain' ? -1 : b.role === 'captain' ? 1 : a.status === b.status ? a.user.name.localeCompare(b.user.name) : a.status === 'accepted' ? -1 : 1));

  return (
    <View style={styles.page}>
      <View style={styles.head}>
        <View style={styles.headIcon}>{team.sport ? <SportIcon sport={team.sport as Sport} size={26} /> : null}</View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title}>{team.name}</Text>
          <Text style={styles.subtitle}>
            {sportWord ? `${sportWord} · ` : ''}
            {accepted.length} {accepted.length === 1 ? 'player' : 'players'} · {myRole}
          </Text>
        </View>
      </View>

      {error && <Text style={styles.error}>{error}</Text>}

      {invited && (
        <View style={[styles.card, styles.cardAccent]}>
          <Text style={styles.cardTitle}>Join {team.name}?</Text>
          <Text style={styles.cardBody}>You'll get invited when the team sets up a game. You can leave any time.</Text>
          <View style={styles.rowGap}>
            <Pressable disabled={busy} onPress={() => run(() => teamsApi.respond(id, true))} style={[styles.btn, styles.flex1]}>
              <Text style={styles.btnText}>Join team</Text>
            </Pressable>
            <Pressable disabled={busy} onPress={() => run(() => teamsApi.respond(id, false), () => router.replace('/player/teams'))} style={styles.btnGhost}>
              <Text style={styles.btnGhostText}>No thanks</Text>
            </Pressable>
          </View>
        </View>
      )}

      {link && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Invite players</Text>
          <Text style={styles.cardBody}>Send this link. Anyone who opens it can join, even if they're new to Kicko.</Text>
          <View style={styles.linkBox}>
            <Text style={styles.linkText} numberOfLines={1}>
              {link}
            </Text>
          </View>
          <View style={styles.rowGap}>
            <Pressable style={[styles.btn, styles.flex1]} onPress={() => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(shareText)}`)} accessibilityRole="link">
              <Text style={styles.btnText}>Send on WhatsApp</Text>
            </Pressable>
            <Pressable
              style={styles.btnGhost}
              onPress={async () => {
                if (await copyToClipboard(link)) {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                }
              }}
            >
              <Text style={styles.btnGhostText}>{copied ? 'Copied' : 'Copy link'}</Text>
            </Pressable>
          </View>

          {isCaptain && (
            <View style={styles.subActions}>
              <Pressable onPress={() => setShowPhone((v) => !v)}>
                <Text style={styles.textLink}>{showPhone ? 'Hide phone invite' : 'Invite by phone number'}</Text>
              </Pressable>
              <Pressable disabled={busy} onPress={() => run(() => teamsApi.resetLink(id))}>
                <Text style={styles.textLinkSoft}>Make a new link</Text>
              </Pressable>
            </View>
          )}
          {isCaptain && showPhone && (
            <View style={styles.mt12}>
              <View style={styles.rowGap}>
                <TextInput value={phone} onChangeText={setPhone} placeholder="+254 7XX XXX XXX" placeholderTextColor={colors.textSoft} style={[styles.input, styles.flex1]} keyboardType="phone-pad" />
                <Pressable
                  disabled={busy || !phone.trim()}
                  onPress={() =>
                    run(
                      () => teamsApi.invite(id, phone.trim()),
                      () => {
                        setPhoneMsg('Invite sent.');
                        setPhone('');
                      },
                    )
                  }
                  style={[styles.btn, (busy || !phone.trim()) && styles.btnDisabled]}
                >
                  <Text style={styles.btnText}>Invite</Text>
                </Pressable>
              </View>
              <Text style={styles.hint}>{phoneMsg ?? 'For players already on Kicko. They get a message to accept.'}</Text>
            </View>
          )}
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Players</Text>
        {isCaptain && accepted.length > 1 && <Text style={styles.cardBody}>Tap a player to let them set up games, make them captain or remove them.</Text>}
        <View style={styles.mt8}>
          {sorted.map((m) => {
            const label = roleLabel(m);
            const isMe = m.user.id === me.user.id;
            const manageable = isCaptain && !isMe && m.role !== 'captain';
            const open = openMember === m.id;
            return (
              <View key={m.id} style={styles.member}>
                <Pressable
                  disabled={!manageable}
                  onPress={() => {
                    setOpenMember(open ? null : m.id);
                    setConfirm(null);
                  }}
                  style={styles.memberRow}
                >
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{m.user.name.charAt(0).toUpperCase()}</Text>
                  </View>
                  <Text style={styles.memberName} numberOfLines={1}>
                    {m.user.name}
                    {isMe ? ' (you)' : ''}
                  </Text>
                  {label && <Text style={[styles.pill, label === 'Invited' && styles.pillSoft]}>{label}</Text>}
                  {manageable && <Text style={styles.chev}>{open ? '⌃' : '⌄'}</Text>}
                </Pressable>

                {open && manageable && (
                  <View style={styles.memberPanel}>
                    {m.status === 'accepted' && (
                      <Pressable disabled={busy} onPress={() => run(() => teamsApi.setCanOrganize(id, m.id, !m.can_organize))} style={styles.toggleRow} accessibilityRole="switch" accessibilityState={{ checked: m.can_organize }}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.toggleTitle}>Can set up games</Text>
                          <Text style={styles.toggleLine}>Book games for the team and invite everyone, like you can.</Text>
                        </View>
                        <View style={[styles.switch, m.can_organize && styles.switchOn]}>
                          <View style={[styles.knob, m.can_organize && styles.knobOn]} />
                        </View>
                      </Pressable>
                    )}

                    {confirm && 'memberId' in confirm && confirm.memberId === m.id ? (
                      <View style={styles.confirm}>
                        <Text style={styles.confirmText}>
                          {confirm.kind === 'captain' ? `Make ${m.user.name} captain? You'll stay on the team as an organiser.` : `Remove ${m.user.name} from ${team.name}?`}
                        </Text>
                        <View style={styles.rowGap}>
                          <Pressable
                            disabled={busy}
                            onPress={() => run(() => (confirm.kind === 'captain' ? teamsApi.makeCaptain(id, m.id) : teamsApi.removeMember(id, m.id)), () => { setConfirm(null); setOpenMember(null); })}
                            style={[styles.btn, styles.flex1, confirm.kind === 'remove' && styles.btnDanger]}
                          >
                            <Text style={styles.btnText}>{confirm.kind === 'captain' ? 'Make captain' : 'Remove'}</Text>
                          </Pressable>
                          <Pressable onPress={() => setConfirm(null)} style={styles.btnGhost}>
                            <Text style={styles.btnGhostText}>Cancel</Text>
                          </Pressable>
                        </View>
                      </View>
                    ) : (
                      <View style={styles.panelActions}>
                        {m.status === 'accepted' && (
                          <Pressable onPress={() => setConfirm({ kind: 'captain', memberId: m.id })}>
                            <Text style={styles.textLink}>Make captain</Text>
                          </Pressable>
                        )}
                        <Pressable onPress={() => setConfirm({ kind: 'remove', memberId: m.id })}>
                          <Text style={styles.textLinkDanger}>{m.status === 'invited' ? 'Cancel invite' : 'Remove from team'}</Text>
                        </Pressable>
                      </View>
                    )}
                  </View>
                )}
              </View>
            );
          })}
        </View>
      </View>

      {isCaptain && (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Team name</Text>
          <View style={styles.rowGap}>
            <TextInput value={rename ?? team.name} onChangeText={setRename} style={[styles.input, styles.flex1]} />
            <Pressable
              disabled={busy || rename === null || !rename.trim() || rename.trim() === team.name}
              onPress={() => run(() => teamsApi.update(id, { name: rename!.trim() }), () => setRename(null))}
              style={[styles.btn, (busy || rename === null || !rename?.trim() || rename?.trim() === team.name) && styles.btnDisabled]}
            >
              <Text style={styles.btnText}>Save</Text>
            </Pressable>
          </View>
        </View>
      )}

      {!invited && (
        <View style={styles.footer}>
          {confirm?.kind === 'leave' || confirm?.kind === 'delete' ? (
            <View style={styles.confirm}>
              <Text style={styles.confirmText}>
                {confirm.kind === 'delete' ? `Delete ${team.name} for everyone? This can't be undone. Games already set up stay as they are.` : `Leave ${team.name}? You can rejoin with the invite link.`}
              </Text>
              <View style={styles.rowGap}>
                <Pressable
                  disabled={busy}
                  onPress={() => run(() => (confirm.kind === 'delete' ? teamsApi.remove(id) : teamsApi.removeMember(id, me.id)), () => router.replace('/player/teams'))}
                  style={[styles.btn, styles.btnDanger, styles.flex1]}
                >
                  <Text style={styles.btnText}>{confirm.kind === 'delete' ? 'Delete team' : 'Leave team'}</Text>
                </Pressable>
                <Pressable onPress={() => setConfirm(null)} style={styles.btnGhost}>
                  <Text style={styles.btnGhostText}>Cancel</Text>
                </Pressable>
              </View>
            </View>
          ) : isCaptain ? (
            <>
              <Pressable onPress={() => setConfirm({ kind: 'delete' })}>
                <Text style={styles.textLinkDanger}>Delete team</Text>
              </Pressable>
              {accepted.length > 1 && <Text style={styles.hint}>To leave, make someone else captain first.</Text>}
            </>
          ) : (
            <Pressable onPress={() => setConfirm({ kind: 'leave' })}>
              <Text style={styles.textLinkDanger}>Leave team</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { width: '100%', maxWidth: 640, gap: 14 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger },
  flex1: { flex: 1 },
  mt8: { marginTop: 8 },
  mt12: { marginTop: 12 },
  rowGap: { flexDirection: 'row', gap: 10, marginTop: 12, alignItems: 'center' },

  head: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 6 },
  headIcon: { width: 52, height: 52, borderRadius: 14, backgroundColor: colors.surface2, alignItems: 'center', justifyContent: 'center' },
  title: { fontFamily: fonts.serif, fontSize: 26, color: colors.text },
  subtitle: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, marginTop: 2 },

  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 16 },
  cardAccent: { borderColor: colors.accent, borderWidth: 1.5 },
  cardTitle: { fontFamily: fonts.sansSemiBold, fontSize: 15.5, color: colors.text },
  cardBody: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, lineHeight: 19, marginTop: 4 },

  linkBox: { marginTop: 12, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border },
  linkText: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.text },
  subActions: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 14 },

  input: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingVertical: 11, paddingHorizontal: 14, fontFamily: fonts.sans, fontSize: 14.5, color: colors.text },
  hint: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 8, lineHeight: 17 },

  btn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 12, paddingHorizontal: 18, alignItems: 'center' },
  btnDanger: { backgroundColor: colors.danger },
  btnDisabled: { opacity: 0.4 },
  btnText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },
  btnGhost: { borderRadius: radius.pill, paddingVertical: 12, paddingHorizontal: 18, borderWidth: 1, borderColor: colors.border, alignItems: 'center' },
  btnGhostText: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  textLink: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.accent },
  textLinkSoft: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.textSoft },
  textLinkDanger: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.danger },

  member: { borderTopWidth: 1, borderTopColor: colors.border },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  avatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.text },
  memberName: { flex: 1, fontFamily: fonts.sansMedium, fontSize: 14.5, color: colors.text },
  pill: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.text, backgroundColor: colors.accentSoft, paddingVertical: 3, paddingHorizontal: 9, borderRadius: radius.pill, overflow: 'hidden' },
  pillSoft: { backgroundColor: colors.surface2, color: colors.textSoft },
  chev: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.textSoft, width: 14, textAlign: 'center' },

  memberPanel: { paddingBottom: 14, paddingLeft: 46, gap: 12 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  toggleTitle: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },
  toggleLine: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, marginTop: 1 },
  switch: { width: 40, height: 24, borderRadius: 12, backgroundColor: colors.surface2, borderWidth: 1, borderColor: colors.border, padding: 2 },
  switchOn: { backgroundColor: colors.accent, borderColor: colors.accent },
  knob: { width: 18, height: 18, borderRadius: 9, backgroundColor: colors.textSoft },
  knobOn: { backgroundColor: colors.accentText, transform: [{ translateX: 16 }] },
  panelActions: { flexDirection: 'row', gap: 20 },

  confirm: { padding: 12, borderRadius: 12, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border },
  confirmText: { fontFamily: fonts.sansMedium, fontSize: 13.5, color: colors.text, lineHeight: 19 },

  footer: { paddingVertical: 8, gap: 4 },
});
