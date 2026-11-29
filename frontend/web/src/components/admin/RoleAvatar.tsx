import { Image, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '@kicko/shared';
import type { AdminUser } from '../../lib/adminApi';

// A person's photo, or their initial tinted by role (owners green, admins
// red…), which is a useful at-a-glance signal on the admin People screens.
export const ROLE_STYLE: Record<AdminUser['role'], { bg: string; color: string }> = {
  player: { bg: colors.accentSoft, color: colors.accent },
  owner: { bg: 'rgba(60,122,92,0.14)', color: colors.good },
  manager: { bg: 'rgba(90,95,102,0.16)', color: colors.textSoft },
  admin: { bg: 'rgba(196,69,63,0.12)', color: colors.danger },
  ceo: { bg: 'rgba(154,111,219,0.16)', color: '#9a6fdb' },
};

export const ROLE_LABEL: Record<AdminUser['role'], string> = { player: 'Player', owner: 'Owner', manager: 'Manager', admin: 'Admin', ceo: 'CEO' };

export const isPendingAdmin = (u: Pick<AdminUser, 'role' | 'admin_approved_at'>) => u.role === 'admin' && !u.admin_approved_at;

export function RoleAvatar({ user, size }: { user: Pick<AdminUser, 'role' | 'name' | 'avatar_url'>; size: number }) {
  const dim = { width: size, height: size, borderRadius: size / 2 };
  if (user.avatar_url) return <Image source={{ uri: user.avatar_url }} style={[styles.img, dim]} />;
  const tone = ROLE_STYLE[user.role];
  return (
    <View style={[styles.circle, dim, { backgroundColor: tone.bg }]}>
      <Text style={[styles.letter, { color: tone.color, fontSize: Math.round(size * 0.4) }]}>{(user.name?.trim()[0] ?? '?').toUpperCase()}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  img: { backgroundColor: colors.surface2 },
  circle: { alignItems: 'center', justifyContent: 'center' },
  letter: { fontFamily: fonts.sansBold },
});
