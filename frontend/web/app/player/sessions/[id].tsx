import { ReactNode, useCallback, useEffect, useState } from 'react';
import { HowToFind } from '../../../src/components/VenueMap';
import { directionsUrl } from '../../../src/lib/placesApi';
import { Image, Linking, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { colors, fonts, radius } from '@kicko/shared';
import {
  isRedacted,
  sessionsApi,
  MatchSession,
  SessionDetail as SessionDetailData,
  SessionParticipant,
  SessionSide,
} from '../../../src/lib/sessionsApi';
import { Payment, isPending } from '../../../src/lib/bookingsApi';
import { usePaymentPolling, isLivePayment, shouldKeepWaiting, PAYMENT_TIMEOUT_MESSAGE } from '../../../src/lib/usePaymentPolling';
import { SportIcon, Sport } from '../../../src/components/SportIcon';
import { MatchCodeCard } from '../../../src/components/player/MatchCodeCard';
import { getSportContent, SportContent } from '../../../src/content/sportContent';
import { useCountdown } from '../../../src/lib/useCountdown';
import { copyToClipboard } from '../../../src/lib/copyToClipboard';
import { useBreadcrumb } from '../../../src/lib/breadcrumbContext';
import { settingsApi } from '../../../src/lib/settingsApi';
import { KickoLoader } from '../../../src/components/KickoLoader';
import { formatKenyaDate, kenyaToday, localDate } from '../../../src/lib/slots';
import { teamsApi, Team } from '../../../src/lib/teamsApi';
import { LinkButton } from '../../../src/components/ui';
import { useMpesaNumber } from '../../../src/components/MpesaNumber';

const ACTIVE_PHASES: MatchSession['phase'][] = ['joining', 'paying', 'awaiting_decision'];
const POLL_MS = 6000;

// Admin-editable via /admin-dashboard/settings — used only to size the
// countdown/progress bar correctly per phase; the server's phase_deadline
// (and, for awaiting_decision, its grace period) stays the source of truth
// for when things actually transition. Defaults match platform_settings'
// own defaults so the countdown is correct even before the fetch resolves.
type PhaseWindows = { joinSeconds: number; paySeconds: number; decisionGraceSeconds: number };
const DEFAULT_PHASE_WINDOWS: PhaseWindows = { joinSeconds: 15 * 60, paySeconds: 5 * 60, decisionGraceSeconds: 10 * 60 };

// ============================================================
// "Match Success" hero — a deliberately fixed-dark, floodlit-stadium
// treatment that ignores the site's light/dark theme toggle on purpose
// (like modalOverlay below, which also hardcodes literal black). This is
// the one moment in the app meant to feel like a broadcast graphic, not
// a form — see MatchSuccessHero further down.
// ============================================================

type StatIconProps = { size?: number; color: string };

function CheckIcon({ size = 40, color }: StatIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M4 12.5l5.5 5.5L20 7" />
    </Svg>
  );
}

function CalendarIcon({ size = 15, color }: StatIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Rect x={3.5} y={5} width={17} height={16} rx={2.5} />
      <Path d="M3.5 10h17" />
      <Path d="M8 3v4M16 3v4" />
    </Svg>
  );
}

function PinIcon({ size = 15, color }: StatIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M12 21s7-7.2 7-12a7 7 0 1 0-14 0c0 4.8 7 12 7 12z" />
      <Circle cx={12} cy={9} r={2.4} />
    </Svg>
  );
}

function UsersIcon({ size = 15, color }: StatIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Circle cx={9} cy={8} r={3.2} />
      <Path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" />
      <Path d="M16 4.2a3.2 3.2 0 0 1 0 6.2" />
      <Path d="M21.5 19.4c0-2.8-2-4.9-5-5.3" />
    </Svg>
  );
}

function WalletIcon({ size = 15, color }: StatIconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Rect x={2.5} y={6} width={19} height={13} rx={2.5} />
      <Path d="M2.5 10h19" />
      <Path d="M16 14.2h3" />
    </Svg>
  );
}

// react-native-web (0.19+) turns these into real CSS @keyframes — reused
// by reference across every piece/ring so they compile to one rule each,
// with only timing (duration/delay) varying per element.
const confettiFallKeyframes = {
  '0%': { opacity: 0, transform: [{ translateY: '-20px' }, { rotate: '0deg' }] },
  '12%': { opacity: 1 },
  '55%': { transform: [{ translateY: '140px' }, { rotate: '190deg' }] },
  '100%': { opacity: 0, transform: [{ translateY: '280px' }, { rotate: '380deg' }] },
} as const;

const pulseRingKeyframes = {
  '0%': { transform: [{ scale: 1 }], opacity: 0.5 },
  '100%': { transform: [{ scale: 1.9 }], opacity: 0 },
} as const;

const popInKeyframes = {
  '0%': { opacity: 0, transform: [{ scale: 0.4 }] },
  '60%': { opacity: 1, transform: [{ scale: 1.08 }] },
  '100%': { opacity: 1, transform: [{ scale: 1 }] },
} as const;

const fadeUpKeyframes = {
  '0%': { opacity: 0, transform: [{ translateY: '14px' }] },
  '100%': { opacity: 1, transform: [{ translateY: '0px' }] },
} as const;

const CONFETTI_COLORS = ['#E8B65A', '#3C7A5C', '#FFFFFF', '#C08A3E'];
// Golden-angle spacing (i * 137.5° mod 100) spreads pieces across the
// width without visible clustering, deterministically — no Math.random.
const CONFETTI_PIECES = Array.from({ length: 26 }, (_, i) => ({
  left: `${(i * 137.5) % 100}%`,
  delay: (i % 7) * 0.16,
  duration: 2.3 + (i % 5) * 0.26,
  color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
  size: 5 + (i % 4) * 1.6,
  square: i % 3 !== 0,
}));

function phaseWindowSeconds(phase: MatchSession['phase'], windows: PhaseWindows): number {
  if (phase === 'joining') return windows.joinSeconds;
  if (phase === 'paying') return windows.paySeconds;
  return windows.decisionGraceSeconds;
}

// awaiting_decision's phase_deadline marks when the session ENTERED that
// phase (already in the past) — the real auto-cancel moment is that plus
// the grace period, so the countdown needs to target that, not the raw
// deadline field itself.
function countdownTargetIso(session: MatchSession, windows: PhaseWindows): string {
  if (session.phase !== 'awaiting_decision') return session.phase_deadline;
  return new Date(new Date(session.phase_deadline).getTime() + windows.decisionGraceSeconds * 1000).toISOString();
}

function phaseLabel(session: MatchSession): string {
  if (session.phase === 'joining') return 'Building the roster';
  if (session.phase === 'paying') return 'Collecting payment';
  if (session.phase === 'awaiting_decision') return "Needs the organizer's decision";
  if (session.phase === 'funded') return 'Confirmed';
  return 'Cancelled';
}

// The breadcrumb's last segment — states the outcome outright once there
// is one, rather than the generic "Match session" label active phases use.
function sessionCrumbLabel(phase: MatchSession['phase']): string {
  if (phase === 'funded') return 'Match confirmed';
  if (phase === 'cancelled') return 'Match cancelled';
  return 'Match session';
}

function inviteLinkUrl(token: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/join-session?token=${token}`;
}

function CopyLinkRow({ label, token }: { label: string; token: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <View style={styles.linkRow}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.linkLabel}>{label}</Text>
        <Text style={styles.linkValue} numberOfLines={1}>
          {inviteLinkUrl(token)}
        </Text>
      </View>
      <Pressable
        style={styles.linkCopyBtn}
        onPress={async () => {
          const ok = await copyToClipboard(inviteLinkUrl(token));
          if (ok) {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }
        }}
      >
        <Text style={styles.linkCopyText}>{copied ? 'Copied!' : 'Copy'}</Text>
      </Pressable>
    </View>
  );
}

function ParticipantRow({ p, canManage, onRemove, removing }: { p: SessionParticipant; canManage: boolean; onRemove: () => void; removing: boolean }) {
  return (
    <View style={styles.participantRow}>
      <View style={styles.participantAvatar}>
        <Text style={styles.participantAvatarText}>{(p.user?.name ?? p.display_name ?? '?').charAt(0).toUpperCase()}</Text>
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.participantName}>
          {p.user?.name ?? p.display_name ?? 'Unclaimed spot'} {p.is_captain && <Text style={styles.captainTag}>Captain</Text>}
        </Text>
        <Text style={styles.participantMeta}>
          {p.status === 'invited' ? 'Invited — awaiting response' : p.paid ? 'Paid' : 'Accepted — awaiting payment'}
        </Text>
      </View>
      {canManage && (
        <LinkButton disabled={removing} onPress={onRemove} variant="danger" label={removing ? '…' : 'Remove'} />
      )}
    </View>
  );
}

// A lineup card, not just a list — the VS divider between the two of these
// is what actually sells the matchday framing.
function SideRosterCard({
  side,
  sportContent,
  rows,
  isOrganizer,
  isCaptain,
  callerSide,
  organizerId,
  myUserId,
  removingId,
  onRemove,
}: {
  side: SessionSide;
  sportContent: SportContent;
  rows: SessionParticipant[] | { redacted: true; count: number };
  isOrganizer: boolean;
  isCaptain: boolean;
  callerSide: SessionSide | null;
  organizerId: string;
  myUserId?: string;
  removingId: string | null;
  onRemove: (participantId: string) => void;
}) {
  return (
    <View style={[styles.sideCard, side === 'home' ? styles.sideCardHome : styles.sideCardAway]}>
      <View style={styles.sideHeader}>
        <View style={[styles.sideBadge, side === 'home' ? styles.sideBadgeHome : styles.sideBadgeAway]}>
          <Text style={styles.sideBadgeText}>{side === 'home' ? sportContent.sideInitials.home : sportContent.sideInitials.away}</Text>
        </View>
        <Text style={styles.sideTitle}>{side === 'home' ? sportContent.sideNames.home : sportContent.sideNames.away}</Text>
      </View>
      {isRedacted(rows) ? (
        <View style={styles.redactedPanel}>
          <Text style={styles.redactedIcon}>🔒</Text>
          <Text style={styles.redactedText}>{rows.count} accepted — roster hidden until you're on this side</Text>
        </View>
      ) : rows.length === 0 ? (
        <Text style={styles.emptyText}>Nobody yet.</Text>
      ) : (
        rows.map((p) => {
          const canManage = isOrganizer || (isCaptain && callerSide === side) || p.user?.id === myUserId;
          const canRemove = canManage && !(side === 'home' && p.user?.id === organizerId);
          return <ParticipantRow key={p.id} p={p} canManage={canRemove} removing={removingId === p.id} onRemove={() => onRemove(p.id)} />;
        })
      )}
    </View>
  );
}

export default function MatchSessionDetail() {
  const { id, preview } = useLocalSearchParams<{ id: string; preview?: string }>();
  const router = useRouter();

  const [detail, setDetail] = useState<SessionDetailData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [topup, setTopup] = useState<{ owed: number; purpose: 'session_topup' | 'session_remainder' } | null>(null);
  const [windows, setWindows] = useState<PhaseWindows>(DEFAULT_PHASE_WINDOWS);

  const [inviteSide, setInviteSide] = useState<SessionSide>('home');
  const [invitePhone, setInvitePhone] = useState('');
  // Teams this player can bring to their side ("Use team X").
  const [myTeams, setMyTeams] = useState<Team[]>([]);
  const [bringing, setBringing] = useState<string | null>(null);
  const [bringNote, setBringNote] = useState<string | null>(null);
  useEffect(() => {
    teamsApi
      .mine()
      .then(({ teams }) => setMyTeams(teams.filter((t) => t.my_status === 'accepted' && t.my_can_organize)))
      .catch(() => {});
  }, []);
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  const mpesa = useMpesaNumber();
  const phone = mpesa.phone;
  const [pendingPayment, setPendingPayment] = useState<Payment | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [showCancelModal, setShowCancelModal] = useState(false);
  // Organizer chose "Pay for the whole game myself" — shows the M-Pesa form.
  const [payingMyself, setPayingMyself] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const data = await sessionsApi.get(id);
      setDetail(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load this session.');
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  useEffect(() => {
    if (!detail || !ACTIVE_PHASES.includes(detail.session.phase)) return;
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [detail?.session.phase, load]);

  // Covers arriving here already authenticated with a claim still pending
  // from join-session.tsx (e.g. logged in separately, then navigated in
  // directly) — join-session.tsx itself handles the immediate case.
  useEffect(() => {
    if (!id || !detail || detail.my_participant) return;
    const raw = localStorage.getItem('kicko-pending-claim');
    if (!raw) return;
    try {
      const pending = JSON.parse(raw) as { sessionId: string; claimToken: string };
      if (pending.sessionId !== id) return;
      sessionsApi.claim(id, pending.claimToken).then(() => {
        localStorage.removeItem('kicko-pending-claim');
        load();
      }).catch(() => {});
    } catch {
      localStorage.removeItem('kicko-pending-claim');
    }
  }, [id, detail?.my_participant, load]);

  useEffect(() => {
    if (!detail || !id || detail.session.phase !== 'awaiting_decision') {
      setTopup(null);
      return;
    }
    sessionsApi
      .topupOwed(id)
      .then(setTopup)
      .catch(() => setTopup(null));
  }, [id, detail?.session.phase, detail?.session.resplit_active]);

  useEffect(() => {
    settingsApi
      .get()
      .then(({ settings }) =>
        setWindows({
          joinSeconds: settings.session_join_window_minutes * 60,
          paySeconds: settings.session_pay_window_minutes * 60,
          decisionGraceSeconds: settings.session_decision_grace_minutes * 60,
        })
      )
      .catch(() => {});
  }, []);

  const countdown = useCountdown(detail && ACTIVE_PHASES.includes(detail.session.phase) ? countdownTargetIso(detail.session, windows) : null);

  async function bringTeam(team: Team) {
    if (!id) return;
    setBringing(team.id);
    setInviteError(null);
    try {
      const r = await sessionsApi.bringTeam(id, team.id);
      setBringNote(
        r.invited === 0
          ? `Everyone on ${team.name} is already in this game.`
          : `Invited ${r.invited} ${r.invited === 1 ? 'player' : 'players'} from ${team.name}.${r.skippedFull ? ` ${r.skippedFull} didn't fit, the side is full.` : ''}`,
      );
      await load();
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : 'Could not invite that team.');
    } finally {
      setBringing(null);
    }
  }

  async function submitInvite() {
    if (!id || !invitePhone.trim()) return;
    setInviting(true);
    setInviteError(null);
    try {
      await sessionsApi.invite(id, { side: inviteSide, phone: invitePhone.trim() });
      setInvitePhone('');
      await load();
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : 'Could not send that invite.');
    } finally {
      setInviting(false);
    }
  }

  async function respond(accept: boolean) {
    if (!id) return;
    setSubmitting(true);
    setActionError(null);
    try {
      await sessionsApi.respond(id, accept);
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update your invite.');
    } finally {
      setSubmitting(false);
    }
  }

  async function joinOpen(side: SessionSide) {
    if (!id) return;
    setSubmitting(true);
    setActionError(null);
    try {
      await sessionsApi.joinOpen(id, side);
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not join this session.');
    } finally {
      setSubmitting(false);
    }
  }

  async function completeRoster() {
    if (!id) return;
    setSubmitting(true);
    setActionError(null);
    try {
      await sessionsApi.completeRoster(id);
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not close your roster.');
    } finally {
      setSubmitting(false);
    }
  }

  async function payShare() {
    if (!id || !phone.trim()) {
      setActionError('Enter the phone number to receive the M-Pesa prompt on.');
      return;
    }
    setSubmitting(true);
    setActionError(null);
    try {
      const { payment } = await sessionsApi.pay(id, phone.trim(), mpesa.savePhone);
      setPendingPayment(payment);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not start payment.');
    } finally {
      setSubmitting(false);
    }
  }

  async function payTopUp() {
    if (!id || !phone.trim()) {
      setActionError('Enter the phone number to receive the M-Pesa prompt on.');
      return;
    }
    setSubmitting(true);
    setActionError(null);
    try {
      const { payment } = await sessionsApi.payTopup(id, phone.trim(), mpesa.savePhone);
      setPendingPayment(payment);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not start payment.');
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmPayment(): Promise<'pending' | void> {
    if (!pendingPayment) return;
    setSubmitting(true);
    try {
      const result = await sessionsApi.confirmPayment(pendingPayment.id);
      if (isPending(result)) return 'pending';
      setPendingPayment(null);
      await load();
    } catch (err) {
      if (shouldKeepWaiting(pendingPayment, err)) return 'pending';
      setActionError(err instanceof Error ? err.message : 'Could not confirm payment.');
      if (isLivePayment(pendingPayment)) setPendingPayment(null);
    } finally {
      setSubmitting(false);
    }
  }

  usePaymentPolling(pendingPayment, confirmPayment, () => setActionError(PAYMENT_TIMEOUT_MESSAGE));

  async function resplit() {
    if (!id) return;
    setSubmitting(true);
    setActionError(null);
    try {
      await sessionsApi.resplit(id);
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not resplit this session.');
    } finally {
      setSubmitting(false);
    }
  }

  async function extendRoster(minutes: 15 | 30 | 60) {
    if (!id) return;
    setSubmitting(true);
    setActionError(null);
    try {
      await sessionsApi.extendRoster(id, minutes);
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not add more time.');
    } finally {
      setSubmitting(false);
    }
  }

  async function proceedToPayment() {
    if (!id) return;
    setSubmitting(true);
    setActionError(null);
    try {
      await sessionsApi.proceedToPayment(id);
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not move on to payment.');
    } finally {
      setSubmitting(false);
    }
  }

  async function confirmCancel() {
    if (!id) return;
    setSubmitting(true);
    setActionError(null);
    try {
      await sessionsApi.cancel(id);
      setShowCancelModal(false);
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not cancel this session.');
    } finally {
      setSubmitting(false);
    }
  }

  async function removeParticipant(participantId: string) {
    if (!id) return;
    setRemovingId(participantId);
    setActionError(null);
    try {
      await sessionsApi.removeParticipant(id, participantId);
      await load();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not remove that participant.');
    } finally {
      setRemovingId(null);
    }
  }

  useBreadcrumb(
    detail
      ? [
          { label: 'Home', href: '/player' },
          { label: 'Bookings', href: '/player/bookings' },
          { label: detail.session.venue.name, href: `/player/explore/${detail.session.venue.id}` },
          { label: sessionCrumbLabel(detail.session.phase) },
        ]
      : null
  );

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error}</Text>
      </View>
    );
  }
  if (!detail) {
    return (
      <View style={styles.center}>
        <KickoLoader inline />
      </View>
    );
  }

  // Dev-only: ?preview=roster | payment | paying | confirmed | cancelled shows
  // this session's real details at that stage, for reviewing the screen.
  // Nothing is saved — any button still goes to the backend, which turns it
  // down because the session isn't really at that stage.
  const previewPhase =
    __DEV__ && preview
      ? ({ roster: ['awaiting_decision', 'roster'], payment: ['awaiting_decision', 'payment'], paying: ['paying', null], confirmed: ['funded', null], cancelled: ['cancelled', null] } as Record<string, [MatchSession['phase'], 'roster' | 'payment' | null]>)[preview]
      : undefined;
  const shown: SessionDetailData = previewPhase
    ? {
        ...detail,
        is_organizer: true,
        session: {
          ...detail.session,
          phase: previewPhase[0],
          decision_reason: previewPhase[1],
          phase_deadline: new Date().toISOString(),
          cancellation_reason: previewPhase[0] === 'cancelled' ? "Abandoned by the organizer: the roster didn't fill in time" : detail.session.cancellation_reason,
        },
      }
    : detail;

  const {
    session,
    home,
    away,
    is_organizer,
    is_captain,
    my_participant,
    home_join_link,
    away_join_link,
    per_person_share,
    total_target,
    amount_paid_so_far,
    can_join_open,
    home_full,
    away_full,
  } = shown;

  const iHaveInvite = my_participant?.status === 'invited';
  const iCanPayShare = session.phase === 'paying' && my_participant?.status === 'accepted' && !my_participant.paid;
  const urgentCountdown = countdown.secondsLeft <= 120;
  const isTerminal = session.phase === 'funded' || session.phase === 'cancelled';
  const homeCount = isRedacted(home) ? home.count : home.length;
  const awayCount = isRedacted(away) ? away.count : away.length;
  const sportContent = getSportContent(session.venue.sport);
  // A team game: one team playing among itself, so there's no away side.
  const isTeamGame = session.kind === 'team';
  const sideTeam = (side: SessionSide) => (side === 'home' ? session.home_team : session.away_team) ?? null;
  const sideLabel = (side: SessionSide) => (isTeamGame ? sideTeam('home')?.name ?? 'Players' : side === 'home' ? sportContent.sideNames.home : sportContent.sideNames.away);
  const mySide = detail.caller_side;
  const teamsToBring = mySide && !sideTeam(mySide) ? myTeams.filter((t) => !t.sport || t.sport === session.venue.sport) : [];

  const KTZ = 'Africa/Nairobi';
  const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-KE', { timeZone: KTZ, hour: '2-digit', minute: '2-digit', hour12: false });
  const dayOf = (iso: string) => {
    const d = localDate(new Date(iso));
    if (d === kenyaToday()) return 'Today';
    if (d === localDate(new Date(Date.now() + 86400000))) return 'Tomorrow';
    return formatKenyaDate(d, { weekday: 'short', day: 'numeric', month: 'short' });
  };
  const played = session.phase === 'funded' && new Date(session.end_at).getTime() < Date.now();
  const formatLabel = session.format ? sportContent.sessionFormats.find((f) => f.key === session.format)?.label ?? session.format : null;
  // The roster window ran out: either the backend has paused the session
  // for the organizer, or the clock just hit 0:00 and it's about to (the
  // next poll picks that up). Either way the organizer decides now.
  const rosterExpired = session.phase === 'joining' && countdown.secondsLeft <= 0;
  const rosterDecision = (session.phase === 'awaiting_decision' && session.decision_reason === 'roster') || rosterExpired;
  const stepIndex = session.phase === 'joining' || rosterDecision ? 0 : session.phase === 'paying' || session.phase === 'awaiting_decision' ? 1 : 2;
  // The timer: label + big mm:ss + a bar that empties as the window runs out.
  const clockLabel =
    session.phase === 'joining' ? 'Roster closes in' : session.phase === 'paying' ? 'Everyone pays within' : session.phase === 'awaiting_decision' ? 'Decide within' : null;
  const clockNote =
    countdown.secondsLeft > 0
      ? session.phase === 'awaiting_decision'
        ? rosterDecision
          ? 'If nobody decides, the game is abandoned.'
          : 'If nobody decides, the game is cancelled and everyone is refunded.'
        : null
      : session.phase === 'joining'
        ? is_organizer
          ? "Time's up. Choose what happens next below."
          : "Time's up. The organiser is deciding what happens next."
        : session.phase === 'paying'
          ? "Time's up. Checking who has paid."
          : 'Time is up.';
  const windowSecs = phaseWindowSeconds(session.phase, windows);
  const clockPct = windowSecs > 0 ? Math.max(0, Math.min(100, (countdown.secondsLeft / windowSecs) * 100)) : 0;
  const urgent = countdown.secondsLeft <= 120;
  const paidPct = total_target > 0 ? Math.min(100, (amount_paid_so_far / total_target) * 100) : 0;
  const mapsUrl = directionsUrl(session.venue);
  const shareText = (token: string) => `Join my ${session.venue.sport} game at ${session.venue.name}, ${dayOf(session.start_at).toLowerCase()} ${timeOf(session.start_at)}: ${inviteLinkUrl(token)}`;

  const payPanel = (title: string, amount: number, onPay: () => void) =>
    !pendingPayment ? (
      <>
        <Text style={s2.stepTitle}>{title}</Text>
        <Text style={s2.amount}>KES {amount.toLocaleString()}</Text>
        <Text style={s2.fieldLabel}>M-Pesa number</Text>
        <View style={{ marginBottom: 14 }}>{mpesa.picker}</View>
        <Pressable disabled={submitting} onPress={onPay} style={[s2.btn, submitting && s2.btnDisabled]}>
          <Text style={s2.btnText}>{submitting ? 'Sending the prompt…' : `Pay KES ${amount.toLocaleString()} with M-Pesa`}</Text>
        </Pressable>
      </>
    ) : (
      <View style={s2.centerCol}>
        <Text style={s2.eyebrow}>Check your phone</Text>
        <Text style={s2.stepTitle}>Enter your M-Pesa PIN</Text>
        <Text style={s2.help}>
          We sent a prompt to <Text style={s2.strong}>{pendingPayment.phone_number}</Text> for <Text style={s2.strong}>KES {pendingPayment.amount.toLocaleString()}</Text>.
        </Text>
        {isLivePayment(pendingPayment) ? (
          <Text style={s2.help}>Waiting for M-Pesa to confirm…</Text>
        ) : (
          <LinkButton onPress={confirmPayment} disabled={submitting} variant="quiet" label={submitting ? 'Confirming…' : 'Simulate M-Pesa confirmation'} style={{ alignSelf: 'center' }} />
        )}
      </View>
    );

  // The one thing this player should do next, given the phase and their role.
  let nextStep: ReactNode = null;
  if (session.phase === 'joining' && iHaveInvite) {
    nextStep = (
      <>
        <Text style={s2.stepTitle}>You're invited to play</Text>
        <Text style={s2.help}>Accept to take your spot. You'll pay your share once the roster is set.</Text>
        <View style={s2.row}>
          <Pressable disabled={submitting} onPress={() => respond(true)} style={[s2.btn, s2.flex1]}>
            <Text style={s2.btnText}>Accept</Text>
          </Pressable>
          <Pressable disabled={submitting} onPress={() => respond(false)} style={[s2.btnGhost, s2.flex1]}>
            <Text style={s2.btnGhostText}>Decline</Text>
          </Pressable>
        </View>
      </>
    );
  } else if (iCanPayShare) {
    nextStep = payPanel('Pay your share', per_person_share, payShare);
  } else if ((session.phase === 'awaiting_decision' || rosterExpired) && is_organizer && !session.resplit_active) {
    // The organizer's decision: the roster window ran out ('roster'), or
    // the payment window ran out unfunded ('payment', the original case).
    const owed = topup?.owed ?? Math.max(total_target - amount_paid_so_far, 0);
    if (payingMyself) {
      nextStep = (
        <>
          {payPanel('Pay for the whole game', owed, payTopUp)}
          {!pendingPayment && (
            <LinkButton onPress={() => setPayingMyself(false)} label="Back to the options" style={{ alignSelf: 'center', marginTop: 12 }} />
          )}
        </>
      );
    } else if (rosterDecision) {
      const joined = homeCount + awayCount;
      const left = 60 - (session.roster_extension_minutes ?? 0);
      const lengths = ([15, 30, 60] as const).filter((m) => m <= left);
      nextStep = (
        <>
          <Text style={s2.eyebrow}>Time's up</Text>
          <Text style={s2.stepTitle}>Not everyone joined in time</Text>
          <Text style={s2.help}>
            {joined} {joined === 1 ? 'player has' : 'players have'} joined. What would you like to do?
          </Text>

          <Choice title="Go to payment with who's in" line={`${joined} ${joined === 1 ? 'player pays' : 'players pay'} about KES ${per_person_share.toLocaleString()} each`} onPress={proceedToPayment} disabled={submitting} />

          {lengths.length > 0 && (
            <View style={s2.choice}>
              <Text style={s2.choiceTitle}>Give them more time</Text>
              <Text style={s2.choiceLine}>{left} minutes of extra time left for this game</Text>
              <View style={s2.chipRow}>
                {lengths.map((m) => (
                  <Pressable key={m} disabled={submitting} onPress={() => extendRoster(m)} style={[s2.chipBig, submitting && s2.btnDisabled]} accessibilityLabel={`Add ${m} minutes`}>
                    <Text style={s2.chipBigText}>+{m} min</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          )}

          <Choice title="Pay for the whole game myself" line={`KES ${owed.toLocaleString()}, and the game goes ahead`} onPress={() => setPayingMyself(true)} disabled={submitting} />
          <Choice title="Abandon the game" line="Nobody has paid yet, so there's nothing to refund" onPress={() => setShowCancelModal(true)} disabled={submitting} danger />
        </>
      );
    } else {
      nextStep = (
        <>
          <Text style={s2.eyebrow}>Time's up</Text>
          <Text style={s2.stepTitle}>Not everyone paid. Your call.</Text>
          <Text style={s2.help}>
            KES {amount_paid_so_far.toLocaleString()} of KES {total_target.toLocaleString()} paid.
          </Text>
          <Choice title="Re-split among who paid" line="The players who paid share the rest" onPress={resplit} disabled={submitting} />
          <Choice title="Pay the rest myself" line={`KES ${owed.toLocaleString()}, and the game goes ahead`} onPress={() => setPayingMyself(true)} disabled={submitting} />
          <Choice title="Cancel and refund everyone" line="Everyone who paid gets their money back" onPress={() => setShowCancelModal(true)} disabled={submitting} danger />
        </>
      );
    }
  } else if (topup && topup.owed > 0) {
    nextStep = payPanel(topup.purpose === 'session_remainder' ? 'Cover the gap' : 'Your top-up after the re-split', topup.owed, payTopUp);
  } else if (session.phase === 'awaiting_decision' || rosterExpired) {
    nextStep = (
      <>
        <Text style={s2.stepTitle}>Waiting for the organiser</Text>
        <Text style={s2.help}>{rosterDecision ? "The roster window ran out. The organiser is deciding what happens next." : "Not everyone paid. The organiser is deciding what happens next."}</Text>
      </>
    );
  } else if (session.phase === 'joining' && is_captain) {
    nextStep = (
      <>
        <Text style={s2.stepTitle}>Get your players in</Text>
        <Text style={s2.help}>
          {isTeamGame ? 'Your team has been invited. Send the link to anyone else who should play, or add someone by phone.' : 'Send a link in your group chat, or add someone by phone.'}
        </Text>
        {teamsToBring.length > 0 && (
          <View style={s2.mt12}>
            <Text style={s2.fieldLabel}>Bring a team</Text>
            <View style={s2.chipRow}>
              {teamsToBring.map((t) => (
                <Pressable key={t.id} disabled={!!bringing} onPress={() => bringTeam(t)} style={[s2.chipBig, !!bringing && s2.btnDisabled]} accessibilityLabel={`Invite everyone on ${t.name}`}>
                  <Text style={s2.chipBigText}>{bringing === t.id ? 'Inviting…' : `${t.name} · ${t.member_count ?? 0}`}</Text>
                </Pressable>
              ))}
            </View>
            <Text style={s2.help}>Everyone on the team gets an invite to your side.</Text>
          </View>
        )}
        {bringNote && <Text style={s2.help}>{bringNote}</Text>}
        {home_join_link && <InviteLink label={isTeamGame ? 'Invite link' : `${sportContent.sideNames.home} link`} token={home_join_link} share={shareText(home_join_link)} />}
        {away_join_link && (
          <InviteLink
            label={away_join_link === session.away_invite_token && detail.caller_side === 'away' ? 'Your team link' : `${sportContent.sideNames.away} captain link`}
            token={away_join_link}
            share={shareText(away_join_link)}
          />
        )}
        <Text style={s2.fieldLabel}>Add a player by phone</Text>
        <View style={s2.row}>
          <TextInput value={invitePhone} onChangeText={setInvitePhone} placeholder="0712 345 678" placeholderTextColor={colors.textSoft} keyboardType="phone-pad" inputMode="tel" style={[s2.input, s2.flex1]} />
          <Pressable disabled={inviting} onPress={submitInvite} style={[s2.btnSmall, inviting && s2.btnDisabled]}>
            <Text style={s2.btnText}>{inviting ? 'Sending…' : 'Invite'}</Text>
          </Pressable>
        </View>
        {inviteError && <Text style={s2.error}>{inviteError}</Text>}
        <LinkButton disabled={submitting} onPress={completeRoster} label="My side is complete, close invites" style={{ alignSelf: 'center', marginTop: 12 }} />
      </>
    );
  } else if (can_join_open) {
    nextStep = (
      <>
        <Text style={s2.stepTitle}>Open game. Pick a side.</Text>
        <View style={s2.row}>
          <Pressable disabled={submitting || home_full} onPress={() => joinOpen('home')} style={[s2.btn, s2.flex1, (submitting || home_full) && s2.btnDisabled]}>
            <Text style={s2.btnText}>{home_full ? `${sportContent.sideNames.home} is full` : `Join ${sportContent.sideNames.home}`}</Text>
          </Pressable>
          <Pressable disabled={submitting || away_full} onPress={() => joinOpen('away')} style={[s2.btnGhost, s2.flex1, (submitting || away_full) && s2.btnDisabled]}>
            <Text style={s2.btnGhostText}>{away_full ? `${sportContent.sideNames.away} is full` : `Join ${sportContent.sideNames.away}`}</Text>
          </Pressable>
        </View>
      </>
    );
  } else if (session.phase === 'joining') {
    nextStep = (
      <>
        <Text style={s2.stepTitle}>You're in</Text>
        <Text style={s2.help}>
          {isTeamGame ? "Waiting for the organiser to close the roster. You'll pay your share once it's set." : "Waiting for the captains to finish their sides. You'll pay your share once the roster is set."}
        </Text>
      </>
    );
  } else if (session.phase === 'paying') {
    nextStep = (
      <>
        <Text style={s2.stepTitle}>Your share is paid</Text>
        <Text style={s2.help}>Waiting for the rest of the players to pay.</Text>
      </>
    );
  }

  return (
    <View style={s2.page}>
      {/* Matchday header */}
      <View style={s2.hero}>
        <View style={s2.heroBanner}>
          {session.venue.photos?.[0] ? (
            <Image source={{ uri: session.venue.photos[0] }} style={StyleSheet.absoluteFill} resizeMode="cover" />
          ) : (
            <View style={s2.heroEmpty}>
              <SportIcon sport={session.venue.sport as Sport} size={40} />
            </View>
          )}
          <View style={s2.scrim} />
          <View style={s2.heroTags}>
            <Text style={s2.tag}>{isTeamGame ? 'Team game' : 'Versus'}</Text>
            {formatLabel && <Text style={s2.tag}>{formatLabel}</Text>}
          </View>
        </View>
        <View style={s2.heroBody}>
          <Text style={s2.venue}>{session.venue.name}</Text>
          <Text style={s2.when}>
            {dayOf(session.start_at)} · {timeOf(session.start_at)}–{timeOf(session.end_at)}
          </Text>
          <View style={s2.heroFoot}>
            <Text style={s2.where}>{session.venue.location}</Text>
            <LinkButton onPress={() => Linking.openURL(mapsUrl)} label="Directions" />
          </View>
          <HowToFind note={session.venue.directions_note} />
        </View>
      </View>

      {session.phase === 'cancelled' ? (
        <View style={s2.card}>
          <Text style={s2.eyebrowMuted}>Cancelled</Text>
          <Text style={s2.stepTitle}>This game didn't go ahead</Text>
          <Text style={s2.help}>{session.cancellation_reason ?? 'The session was cancelled.'} Anyone who paid is refunded under the cancellation policy.</Text>
          <View style={s2.row}>
            <Pressable style={[s2.btn, s2.flex1]} onPress={() => router.push(`/player/explore/${session.venue.id}`)}>
              <Text style={s2.btnText}>Book again</Text>
            </Pressable>
            <Pressable style={[s2.btnGhost, s2.flex1]} onPress={() => router.push('/player/bookings')}>
              <Text style={s2.btnGhostText}>Your bookings</Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <>
          {/* Where the game is in its life: three steps, the clock on the current one */}
          <View style={s2.steps}>
            {['Build the roster', 'Everyone pays', played ? 'Played' : 'Game on'].map((label, i) => {
              const done = i < stepIndex || session.phase === 'funded';
              const current = i === stepIndex && session.phase !== 'funded';
              return (
                <View key={label} style={s2.step}>
                  <View style={[s2.stepDot, done && s2.stepDotDone, current && s2.stepDotCurrent]}>
                    {done ? <Text style={s2.stepTick}>✓</Text> : <Text style={[s2.stepNum, current && s2.stepNumCurrent]}>{i + 1}</Text>}
                  </View>
                  <Text style={[s2.stepLabel, (done || current) && s2.stepLabelOn]}>{label}</Text>
                </View>
              );
            })}
          </View>
          {clockLabel && (
            <View style={[s2.timer, urgent && s2.timerUrgent]} accessibilityLiveRegion="polite">
              <View style={s2.timerTop}>
                <Text style={[s2.timerLabel, urgent && s2.timerLabelUrgent]}>{clockLabel}</Text>
                <Text style={[s2.timerTime, urgent && s2.timerTimeUrgent]}>{countdown.label}</Text>
              </View>
              <View style={s2.timerTrack}>
                <View style={[s2.timerFill, urgent && s2.timerFillUrgent, { width: `${clockPct}%` }]} />
              </View>
              {clockNote && <Text style={s2.timerNote}>{clockNote}</Text>}
            </View>
          )}

          {session.phase === 'funded' && (
            <View style={s2.card}>
              <Text style={s2.eyebrow}>{played ? 'Played' : 'Confirmed'}</Text>
              <Text style={s2.stepTitle}>{played ? 'Hope it was a good game' : "Everyone's paid. Game on."}</Text>
              <Text style={s2.help}>
                {homeCount + awayCount} players · pitch paid in full (KES {total_target.toLocaleString()}).
              </Text>
              {played && (
                <Pressable style={[s2.btn, s2.mt12]} onPress={() => router.push(`/player/explore/${session.venue.id}`)}>
                  <Text style={s2.btnText}>Book again</Text>
                </Pressable>
              )}
            </View>
          )}
          {session.phase === 'funded' && !played && <MatchCodeCard sessionId={session.id} framed />}

          {nextStep && <View style={[s2.card, s2.cardAccent]}>{nextStep}</View>}
          {actionError && <Text style={s2.error}>{actionError}</Text>}

          {/* Money, in plain words (P5.6) */}
          {session.phase !== 'funded' && (
            <View style={s2.money}>
              <View style={s2.moneyRow}>
                <Text style={s2.moneyLabel}>Each player pays</Text>
                <Text style={s2.moneyValue}>KES {per_person_share.toLocaleString()}</Text>
              </View>
              <View style={s2.bar}>
                <View style={[s2.barFill, { width: `${paidPct}%` }]} />
              </View>
              <Text style={s2.moneyNote}>
                KES {amount_paid_so_far.toLocaleString()} of {total_target.toLocaleString()} paid so far
              </Text>
            </View>
          )}
        </>
      )}

      {/* Lineup */}
      <Text style={s2.sectionTitle}>Lineup</Text>
      <View style={s2.lineup}>
        {((isTeamGame ? ['home'] : ['home', 'away']) as SessionSide[]).map((side) => {
          const rows = side === 'home' ? home : away;
          const count = side === 'home' ? homeCount : awayCount;
          return (
            <View key={side} style={s2.side}>
              <View style={s2.sideHead}>
                <Text style={[s2.sideBadge, side === 'away' && s2.sideBadgeAway]}>{side === 'home' ? sportContent.sideInitials.home : sportContent.sideInitials.away}</Text>
                <Text style={s2.sideName} numberOfLines={1}>
                  {sideLabel(side)}
                  {!isTeamGame && sideTeam(side) ? ` · ${sideTeam(side)!.name}` : ''}
                </Text>
                <Text style={s2.sideCount}>{count}</Text>
              </View>
              {isRedacted(rows) ? (
                <View style={s2.hidden}>
                  <LockIcon />
                  <Text style={s2.hiddenText}>
                    {rows.count} {rows.count === 1 ? 'player has' : 'players have'} joined. You'll see their names once you're on this side.
                  </Text>
                </View>
              ) : rows.length === 0 ? (
                <Text style={s2.emptySide}>No players yet</Text>
              ) : (
                rows.map((p) => {
                  const canManage = is_organizer || (is_captain && detail.caller_side === side) || p.user?.id === my_participant?.user?.id;
                  const canRemove = canManage && !(side === 'home' && p.user?.id === session.organizer_id) && session.phase === 'joining';
                  const isMe = p.user?.id && p.user.id === my_participant?.user?.id;
                  const state = p.status === 'invited' ? 'Invited' : p.paid ? 'Paid' : 'Joined';
                  return (
                    <View key={p.id} style={s2.player}>
                      <Text style={s2.avatar}>{(p.user?.name ?? p.display_name ?? '?').charAt(0).toUpperCase()}</Text>
                      <View style={s2.flex1}>
                        <Text style={s2.playerName} numberOfLines={1}>
                          {p.user?.name ?? p.display_name ?? 'Open spot'}
                          {isMe ? ' (you)' : ''}
                        </Text>
                        {p.is_captain && <Text style={s2.captain}>Captain</Text>}
                      </View>
                      <Text style={[s2.pState, state === 'Paid' && s2.pStatePaid, state === 'Invited' && s2.pStateInvited]}>{state}</Text>
                      {canRemove && (
                        <Pressable disabled={removingId === p.id} onPress={() => removeParticipant(p.id)} accessibilityLabel={`Remove ${p.user?.name ?? 'player'}`}>
                          <Text style={s2.remove}>{removingId === p.id ? '…' : 'Remove'}</Text>
                        </Pressable>
                      )}
                    </View>
                  );
                })
              )}
            </View>
          );
        })}
      </View>

      {session.phase === 'awaiting_decision' && is_organizer && (
        <LinkButton onPress={() => setShowCancelModal(true)} variant="danger" label="Cancel this session" style={{ alignSelf: 'center', marginTop: 12 }} />
      )}

      {showCancelModal && (
        <View style={styles.modalOverlay}>
          <View style={styles.modal}>
            <Text style={s2.stepTitle}>{rosterDecision ? 'Abandon this game?' : 'Cancel this session?'}</Text>
            <Text style={s2.help}>
              {rosterDecision ? "The game won't go ahead and the invites are closed. This can't be undone." : "Anyone who's paid is refunded under the cancellation policy. This can't be undone."}
            </Text>
            {actionError && <Text style={s2.error}>{actionError}</Text>}
            <View style={s2.row}>
              <Pressable disabled={submitting} onPress={() => setShowCancelModal(false)} style={[s2.btnGhost, s2.flex1]}>
                <Text style={s2.btnGhostText}>Keep it</Text>
              </Pressable>
              <Pressable disabled={submitting} onPress={confirmCancel} style={[s2.btn, s2.flex1]}>
                <Text style={s2.btnText}>{submitting ? 'Cancelling…' : rosterDecision ? 'Abandon the game' : 'Cancel and refund'}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

function Choice({ title, line, onPress, disabled, danger }: { title: string; line: string; onPress: () => void; disabled?: boolean; danger?: boolean }) {
  return (
    <Pressable disabled={disabled} onPress={onPress} accessibilityRole="button" style={[s2.choice, disabled && s2.btnDisabled]}>
      <View style={s2.flex1}>
        <Text style={[s2.choiceTitle, danger && s2.choiceDanger]}>{title}</Text>
        <Text style={s2.choiceLine}>{line}</Text>
      </View>
      <Text style={[s2.choiceArrow, danger && s2.choiceDanger]}>›</Text>
    </Pressable>
  );
}

function LockIcon() {
  return (
    <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.textSoft} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <Rect x={5} y={11} width={14} height={9} rx={2} />
      <Path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </Svg>
  );
}

function InviteLink({ label, token, share }: { label: string; token: string; share: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <View style={s2.invite}>
      <View style={s2.flex1}>
        <Text style={s2.inviteLabel}>{label}</Text>
        <Text style={s2.inviteUrl} numberOfLines={1}>
          {inviteLinkUrl(token)}
        </Text>
      </View>
      <Pressable
        style={s2.chip}
        onPress={async () => {
          if (await copyToClipboard(inviteLinkUrl(token))) {
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }
        }}
      >
        <Text style={s2.chipText}>{copied ? 'Copied' : 'Copy'}</Text>
      </Pressable>
      <Pressable style={s2.chip} onPress={() => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(share)}`)} accessibilityRole="link">
        <Text style={s2.chipText}>WhatsApp</Text>
      </Pressable>
    </View>
  );
}

const s2 = StyleSheet.create({
  page: { width: '100%', maxWidth: 760, gap: 14 },
  flex1: { flex: 1, minWidth: 0 },
  row: { flexDirection: 'row', gap: 10, marginTop: 12, alignItems: 'center' },
  mt12: { marginTop: 12 },

  hero: { borderRadius: 18, overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  heroBanner: { height: 140, backgroundColor: colors.surface2 },
  heroEmpty: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center' } as any,
  scrim: { ...StyleSheet.absoluteFill, backgroundImage: 'linear-gradient(to top, rgba(0,0,0,0.5), rgba(0,0,0,0) 60%)' } as any,
  heroTags: { position: 'absolute', left: 12, bottom: 12, flexDirection: 'row', gap: 6 },
  tag: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: '#fff', backgroundColor: 'rgba(0,0,0,0.55)', paddingVertical: 4, paddingHorizontal: 10, borderRadius: radius.pill, overflow: 'hidden' },
  heroBody: { padding: 16, gap: 2 },
  venue: { fontFamily: fonts.serif, fontSize: 24, color: colors.text },
  when: { fontFamily: fonts.sansBold, fontSize: 18, color: colors.text },
  heroFoot: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 2 },
  where: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft },

  steps: { flexDirection: 'row', justifyContent: 'space-between', gap: 6, marginTop: 4 },
  step: { flex: 1, alignItems: 'center', gap: 6 },
  stepDot: { width: 28, height: 28, borderRadius: 14, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bg },
  stepDotDone: { backgroundColor: colors.accent, borderColor: colors.accent },
  stepDotCurrent: { borderColor: colors.accent, borderWidth: 2 },
  stepTick: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.accentText },
  stepNum: { fontFamily: fonts.sansBold, fontSize: 12.5, color: colors.textSoft },
  stepNumCurrent: { color: colors.accent },
  stepLabel: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.textSoft, textAlign: 'center' },
  stepLabelOn: { color: colors.text },
  timer: { padding: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.accent, backgroundColor: colors.accentSoft, gap: 10 },
  timerUrgent: { borderColor: colors.danger },
  timerTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  timerLabel: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  timerLabelUrgent: { color: colors.danger },
  timerTime: { fontFamily: fonts.sansBold, fontSize: 34, lineHeight: 38, color: colors.text, fontVariant: ['tabular-nums'] },
  timerTimeUrgent: { color: colors.danger },
  timerTrack: { height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: 'hidden' },
  timerFill: { height: 6, backgroundColor: colors.accent },
  timerFillUrgent: { backgroundColor: colors.danger },
  timerNote: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft },
  clock: { alignSelf: 'center', fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.text, backgroundColor: colors.accentSoft, paddingVertical: 6, paddingHorizontal: 14, borderRadius: radius.pill, overflow: 'hidden', fontVariant: ['tabular-nums'] },
  clockUrgent: { backgroundColor: colors.accent, color: colors.accentText },

  card: { padding: 16, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  cardAccent: { borderColor: colors.accent },
  eyebrow: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.accent },
  eyebrowMuted: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.textSoft },
  stepTitle: { fontFamily: fonts.serif, fontSize: 20, color: colors.text, marginTop: 2 },
  help: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, lineHeight: 20, marginTop: 4 },
  amount: { fontFamily: fonts.sansBold, fontSize: 26, color: colors.text, marginTop: 4 },
  strong: { fontFamily: fonts.sansBold, color: colors.text },
  fieldLabel: { fontFamily: fonts.sansMedium, fontSize: 13, color: colors.text, marginTop: 14, marginBottom: 6 },
  input: { backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, fontFamily: fonts.sans, fontSize: 14.5, color: colors.text } as any,
  btn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 13, paddingHorizontal: 18, alignItems: 'center', marginTop: 0 },
  btnSmall: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 12, paddingHorizontal: 18 },
  btnText: { fontFamily: fonts.sansBold, fontSize: 14, color: colors.accentText },
  btnGhost: { borderRadius: radius.pill, paddingVertical: 13, paddingHorizontal: 18, alignItems: 'center', borderWidth: 1, borderColor: colors.border },
  btnGhostText: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  btnDisabled: { opacity: 0.45 },
  link: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.accent },
  linkRow: { marginTop: 14, alignSelf: 'flex-start' },
  danger: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.danger },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginTop: 8 },
  centerCol: { alignItems: 'center', gap: 4 },

  choice: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 10, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.bg },
  choiceTitle: { fontFamily: fonts.sansBold, fontSize: 14.5, color: colors.text, width: '100%' },
  choiceLine: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, width: '100%' },
  choiceArrow: { fontFamily: fonts.sansBold, fontSize: 18, color: colors.textSoft },
  choiceDanger: { color: colors.danger },
  chipRow: { flexDirection: 'row', gap: 8, marginTop: 8, width: '100%' },
  chipBig: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: radius.pill, backgroundColor: colors.accent },
  chipBigText: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.accentText },
  invite: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12, padding: 10, borderRadius: 12, backgroundColor: colors.bg, borderWidth: 1, borderColor: colors.border },
  inviteLabel: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.text },
  inviteUrl: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft },
  chip: { paddingVertical: 7, paddingHorizontal: 12, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  chipText: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.text },

  money: { padding: 14, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: 8 },
  moneyRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  moneyLabel: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft },
  moneyValue: { fontFamily: fonts.sansBold, fontSize: 16, color: colors.text },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: 'hidden' },
  barFill: { height: 6, backgroundColor: colors.accent },
  moneyNote: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft },

  sectionTitle: { fontFamily: fonts.serifMedium, fontSize: 18, color: colors.text, marginTop: 8 },
  lineup: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  side: { flexGrow: 1, flexBasis: 260, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: 10 },
  sideHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  sideBadge: { width: 28, height: 28, borderRadius: 14, textAlign: 'center', lineHeight: 28, fontFamily: fonts.sansBold, fontSize: 13, backgroundColor: colors.accent, color: colors.accentText, overflow: 'hidden' },
  sideBadgeAway: { backgroundColor: colors.text, color: colors.bg },
  sideName: { flex: 1, fontFamily: fonts.sansBold, fontSize: 15, color: colors.text },
  sideCount: { fontFamily: fonts.sansBold, fontSize: 13, color: colors.textSoft },
  hidden: { flexDirection: 'row', gap: 8, alignItems: 'flex-start' },
  hiddenText: { flex: 1, fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, lineHeight: 18 },
  emptySide: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft },
  player: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 32, height: 32, borderRadius: 16, textAlign: 'center', lineHeight: 32, fontFamily: fonts.sansBold, fontSize: 13, color: colors.text, backgroundColor: colors.surface2, overflow: 'hidden' },
  playerName: { fontFamily: fonts.sansSemiBold, fontSize: 14, color: colors.text },
  captain: { fontFamily: fonts.sansSemiBold, fontSize: 11.5, color: colors.accent },
  pState: { fontFamily: fonts.sansSemiBold, fontSize: 11.5, color: colors.textSoft, paddingVertical: 3, paddingHorizontal: 9, borderRadius: radius.pill, backgroundColor: colors.surface2, overflow: 'hidden' },
  pStatePaid: { backgroundColor: colors.accentSoft, color: colors.text },
  pStateInvited: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.border },
  remove: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.danger },
});

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 60 },
  error: { fontFamily: fonts.sans, fontSize: 13, color: colors.danger, marginBottom: 12 },

  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, marginBottom: 20 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  title: { fontFamily: fonts.serif, fontSize: 24, color: colors.text },
  formatTag: {
    fontFamily: fonts.sansBold,
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
    color: colors.accent,
    backgroundColor: colors.accentSoft,
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  subtitle: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, marginTop: 4 },
  cancelBtn: { borderWidth: 1, borderColor: colors.danger, borderRadius: radius.pill, paddingVertical: 8, paddingHorizontal: 16 },
  cancelBtnText: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.danger },

  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 18,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: 18,
    marginBottom: 18,
    overflow: 'hidden',
    backgroundImage: `repeating-linear-gradient(-45deg, ${colors.surface2} 0px, ${colors.surface2} 1px, transparent 1px, transparent 22px)`,
  } as any,
  bannerLabel: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text, marginBottom: 8 },
  progressTrack: { height: 6, borderRadius: 3, backgroundColor: colors.surface2, overflow: 'hidden' },
  progressFill: { height: '100%', backgroundColor: colors.accent, borderRadius: 3 },
  progressFillUrgent: { backgroundColor: colors.danger },

  // A "match clock" readout — the scoreboard treatment leans into the
  // football theme instead of a plain timestamp.
  clockBox: {
    alignItems: 'center',
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: 10,
    paddingHorizontal: 18,
    minWidth: 118,
  },
  clockBoxUrgent: { borderColor: colors.danger },
  clockLabel: { fontFamily: fonts.sansBold, fontSize: 9.5, letterSpacing: 0.8, color: colors.textSoft, marginBottom: 3 },
  clockLabelUrgent: { color: colors.danger },
  clockTime: {
    fontFamily: fonts.sansBold,
    fontSize: 26,
    color: colors.text,
    fontVariant: ['tabular-nums'],
  } as any,
  clockTimeUrgent: { color: colors.danger },

  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 20, marginBottom: 18 },
  cardTitle: { fontFamily: fonts.serifMedium, fontSize: 16, color: colors.text, marginBottom: 14 },
  priceLine: { fontFamily: fonts.serif, fontSize: 24, color: colors.text, marginBottom: 14 },

  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border },
  linkLabel: { fontFamily: fonts.sansBold, fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.5, color: colors.textSoft, marginBottom: 3 },
  linkValue: { fontFamily: fonts.sans, fontSize: 13, color: colors.text },
  linkCopyBtn: { backgroundColor: colors.accentSoft, borderRadius: radius.pill, paddingVertical: 8, paddingHorizontal: 14 },
  linkCopyText: { fontFamily: fonts.sansBold, fontSize: 12, color: colors.accent },

  inviteRow: { flexDirection: 'row', gap: 12, alignItems: 'center', flexWrap: 'wrap' },
  inviteInput: {
    flex: 1,
    minWidth: 180,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.text,
    outlineStyle: 'none',
  } as any,
  inviteBtn: { paddingHorizontal: 20 },
  linkAction: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.accent, marginTop: 14 },

  phoneInput: {
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    fontFamily: fonts.sans,
    fontSize: 14,
    color: colors.text,
    marginBottom: 14,
    outlineStyle: 'none',
  } as any,

  btn: { backgroundColor: colors.accent, borderRadius: radius.pill, paddingVertical: 13, paddingHorizontal: 18, alignItems: 'center' },
  btnDisabled: { opacity: 0.4 },
  btnText: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.accentText },
  btnOutline: { backgroundColor: 'transparent', borderWidth: 1, borderColor: colors.border },
  btnOutlineText: { fontFamily: fonts.sansBold, fontSize: 13.5, color: colors.text },
  joinOpenBtn: { flex: 1, minWidth: 140 },

  stkPanel: { alignItems: 'center', paddingVertical: 6 },
  stkIcon: { fontSize: 28, marginBottom: 10 },
  stkTitle: { fontFamily: fonts.serifMedium, fontSize: 15, color: colors.text, marginBottom: 8 },
  stkBody: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft, textAlign: 'center', lineHeight: 19, marginBottom: 14 },
  stkStrong: { fontFamily: fonts.sansBold, color: colors.text },
  confirmLink: { fontFamily: fonts.sansSemiBold, fontSize: 12.5, color: colors.accent, textDecorationLine: 'underline' },

  rosterGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 16, alignItems: 'flex-start' },
  sideCard: { flexGrow: 1, flexBasis: 300, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 20, borderTopWidth: 3 },
  sideCardHome: { borderTopColor: colors.accent },
  sideCardAway: { borderTopColor: colors.textSoft },
  sideHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
  sideBadge: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  sideBadgeHome: { backgroundColor: colors.accentSoft },
  sideBadgeAway: { backgroundColor: colors.surface2 },
  sideBadgeText: { fontFamily: fonts.sansBold, fontSize: 11.5, color: colors.text },
  sideTitle: { fontFamily: fonts.serifMedium, fontSize: 15, color: colors.text },

  vsWrap: { alignSelf: 'center', paddingHorizontal: 4 },
  vsBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.bg,
    borderWidth: 2,
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  vsBadgeText: { fontFamily: fonts.serif, fontSize: 13, color: colors.accent },
  emptyText: { fontFamily: fonts.sans, fontSize: 13, color: colors.textSoft },

  redactedPanel: { alignItems: 'center', paddingVertical: 24 },
  redactedIcon: { fontSize: 22, marginBottom: 8 },
  redactedText: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft, textAlign: 'center' },

  participantRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.border },
  participantAvatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  participantAvatarText: { fontFamily: fonts.serif, fontSize: 14, color: colors.accent },
  participantName: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: colors.text },
  captainTag: { fontFamily: fonts.sansBold, fontSize: 10.5, color: colors.accent },
  participantMeta: { fontFamily: fonts.sans, fontSize: 12, color: colors.textSoft, marginTop: 2 },
  removeLink: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: colors.danger },

  terminalHero: {
    alignItems: 'center',
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingVertical: 36,
    paddingHorizontal: 24,
    marginBottom: 18,
  },
  heroDetails: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 30, marginBottom: 22 },
  heroDetail: { alignItems: 'center', minWidth: 96 },
  heroDetailLabel: { fontFamily: fonts.sansBold, fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.5, color: colors.textSoft, marginBottom: 5 },
  heroDetailValue: { fontFamily: fonts.sansBold, fontSize: 15, color: colors.text, textAlign: 'center' },
  heroIconRing: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
    backgroundImage: `radial-gradient(circle, ${colors.accentSoft}, transparent 70%)`,
  } as any,
  heroIconRingMuted: { backgroundImage: `radial-gradient(circle, ${colors.surface2}, transparent 70%)` } as any,
  heroIconBig: { fontSize: 40 },
  heroTitle: { fontFamily: fonts.serif, fontSize: 24, color: colors.text, marginBottom: 10 },
  heroBody: { fontFamily: fonts.sans, fontSize: 14, color: colors.textSoft, textAlign: 'center', lineHeight: 21, marginBottom: 22, maxWidth: 440 },
  heroReasonBox: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingVertical: 14,
    paddingHorizontal: 20,
    marginBottom: 18,
    maxWidth: 440,
  },
  heroReasonLabel: { fontFamily: fonts.sansBold, fontSize: 10.5, textTransform: 'uppercase', letterSpacing: 0.5, color: colors.danger, marginBottom: 6, textAlign: 'center' },
  heroReasonText: { fontFamily: fonts.sansMedium, fontSize: 13.5, color: colors.text, textAlign: 'center', lineHeight: 19 },
  heroActions: { flexDirection: 'row', gap: 12, flexWrap: 'wrap', justifyContent: 'center' },

  // Fixed-dark "floodlit stadium" panel — literal colors throughout
  // (never colors.text/colors.bg), since this deliberately ignores the
  // site's light/dark toggle. See the big comment above the icon/keyframe
  // constants for why.
  successHero: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: radius.lg,
    marginBottom: 18,
    backgroundColor: '#10140F',
    backgroundImage:
      'radial-gradient(60% 50% at 15% 0%, rgba(232,182,90,0.35), transparent 60%), radial-gradient(55% 45% at 85% 0%, rgba(60,122,92,0.30), transparent 60%), linear-gradient(180deg, #171C14 0%, #0E120D 100%)',
  } as any,
  confettiLayer: { position: 'absolute', top: 0, left: 0, right: 0, height: 260, overflow: 'hidden' },
  confettiPiece: { position: 'absolute', top: 0 } as any,
  successContent: { alignItems: 'center', paddingVertical: 44, paddingHorizontal: 24, position: 'relative', zIndex: 1 },

  successKicker: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.09)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    borderRadius: radius.pill,
    paddingVertical: 7,
    paddingHorizontal: 14,
    marginBottom: 22,
  },
  successKickerDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#3C7A5C' },
  successKickerText: { fontFamily: fonts.sansBold, fontSize: 11, textTransform: 'uppercase', letterSpacing: 1, color: 'rgba(255,255,255,0.85)' },

  successBadgeWrap: { width: 116, height: 116, alignItems: 'center', justifyContent: 'center', marginBottom: 22 },
  successPulseRing: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    marginTop: -55,
    marginLeft: -55,
    width: 110,
    height: 110,
    borderRadius: 55,
    borderWidth: 2,
    borderColor: '#E8B65A',
  } as any,
  successBadge: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#E8B65A',
    boxShadow: '0 0 32px rgba(232,182,90,0.55)',
    zIndex: 2,
  } as any,

  successTitle: { fontFamily: fonts.serif, fontSize: 40, color: '#FFFFFF', marginBottom: 10, letterSpacing: -0.5 },
  successTitleAccent: { color: '#E8B65A' },
  successSubtitle: { fontFamily: fonts.sans, fontSize: 14.5, color: 'rgba(255,255,255,0.72)', textAlign: 'center', lineHeight: 21, marginBottom: 30, maxWidth: 420 },

  ticket: {
    width: '100%',
    maxWidth: 560,
    flexDirection: 'row',
    flexWrap: 'wrap',
    backgroundColor: '#FFFBF3',
    borderRadius: radius.lg,
    overflow: 'hidden',
    marginBottom: 28,
    boxShadow: '0 18px 40px rgba(0,0,0,0.35)',
  } as any,
  ticketStub: { flexBasis: 210, flexGrow: 1, padding: 22, alignItems: 'flex-start' },
  ticketSportBadge: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#F3E7D2', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  ticketKicker: { fontFamily: fonts.sansBold, fontSize: 10, textTransform: 'uppercase', letterSpacing: 0.6, color: '#B08A4E', marginBottom: 3 },
  ticketVenue: { fontFamily: fonts.serifMedium, fontSize: 17, color: '#1E2126', marginBottom: 5 },
  ticketDate: { fontFamily: fonts.sans, fontSize: 13, color: '#6B6152' },
  ticketDivider: { width: 0, borderLeftWidth: 1.5, borderStyle: 'dashed', borderLeftColor: 'rgba(30,33,38,0.22)', alignSelf: 'stretch', marginVertical: 18 } as any,
  ticketStats: { flexBasis: 220, flexGrow: 1, padding: 22, gap: 16, justifyContent: 'center' },
  ticketStat: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  ticketStatIcon: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#F3E7D2', alignItems: 'center', justifyContent: 'center' },
  ticketStatLabel: { fontFamily: fonts.sansBold, fontSize: 9.5, textTransform: 'uppercase', letterSpacing: 0.5, color: '#B08A4E', marginBottom: 2 },
  ticketStatValue: { fontFamily: fonts.sansSemiBold, fontSize: 13.5, color: '#1E2126' },

  successActions: { flexDirection: 'row', justifyContent: 'center' },
  successBtn: { backgroundColor: '#E8B65A', borderRadius: radius.pill, paddingVertical: 15, paddingHorizontal: 28, boxShadow: '0 8px 24px rgba(232,182,90,0.35)' } as any,
  successBtnText: { fontFamily: fonts.sansBold, fontSize: 14.5, color: '#1E2126' },

  modalOverlay: {
    position: 'fixed' as any,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
  },
  modal: { width: '90%', maxWidth: 420, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, padding: 24 },
});
