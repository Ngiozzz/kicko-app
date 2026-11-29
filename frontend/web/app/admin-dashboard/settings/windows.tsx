import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '@kicko/shared';
import { usePlatformSettings } from '../../../src/lib/usePlatformSettings';
import { PanelCard, PanelLoading, SaveRow, TileGrid, StatTile, TileStat } from '../../../src/components/admin/settingsPanel';

// Same defaults as the backend (sideSize.service.ts), shown until saved.
const DEFAULTS: Record<string, { players: number; subs: number }> = {
  football: { players: 5, subs: 5 },
  basketball: { players: 5, subs: 3 },
  volleyball: { players: 6, subs: 2 },
  rugby: { players: 15, subs: 5 },
  tennis: { players: 2, subs: 0 },
  padel: { players: 2, subs: 0 },
};
const SPORTS = [
  { key: 'football', label: 'Football' },
  { key: 'basketball', label: 'Basketball' },
  { key: 'volleyball', label: 'Volleyball' },
  { key: 'rugby', label: 'Rugby' },
  { key: 'tennis', label: 'Tennis' },
  { key: 'padel', label: 'Padel' },
];

export default function AdminMatchWindows() {
  const {
    settings,
    joinMin,
    setJoinMin,
    payMin,
    setPayMin,
    graceMin,
    setGraceMin,
    maxPerSide,
    setMaxPerSide,
    codeShowMin,
    setCodeShowMin,
    codeEntryMin,
    setCodeEntryMin,
    holdMin,
    setHoldMin,
    sideLimits,
    setSideLimits,
    saving,
    saved,
    error,
    handleSave,
  } = usePlatformSettings();

  const tiles = [
    { title: 'Join window', value: joinMin, setValue: setJoinMin, unit: 'min', hint: 'How long invited players have to accept before the roster locks.' },
    { title: 'Pay window', value: payMin, setValue: setPayMin, unit: 'min', hint: 'How long everyone has to pay their share once the roster is set.' },
    { title: 'Decision grace', value: graceMin, setValue: setGraceMin, unit: 'min', hint: 'How long the organizer has to resplit, top up, or cancel a stalled session.' },
    { title: 'Ceiling for any side', value: maxPerSide, setValue: setMaxPerSide, unit: 'people', hint: 'A safety limit above every sport. Each sport’s own size (below) applies first.' },
  ];

  const codeTiles = [
    { title: 'Code shows', value: codeShowMin, setValue: setCodeShowMin, unit: 'min before', hint: 'When the booker or captain first sees the match code, before kick-off.' },
    { title: 'Entry closes', value: codeEntryMin, setValue: setCodeEntryMin, unit: 'min after', hint: 'The latest the venue can enter the code, after kick-off. No code by then puts the payout on hold.' },
    { title: 'Payout hold', value: holdMin, setValue: setHoldMin, unit: 'min', hint: 'How long players can report a problem after check-in before the venue is paid.' },
  ];

  return (
    <View>
      <Text style={styles.title}>Match windows</Text>
      <Text style={styles.subtitle}>How long each phase of a shared match session stays open before it advances.</Text>

      {!settings && !error ? (
        <PanelLoading title="Match session windows" />
      ) : (
        <PanelCard title="Match session windows" subtitle="Changes apply platform-wide, immediately.">
          <TileGrid>
            {tiles.map((tile) => (
              <StatTile key={tile.title} title={tile.title} hint={tile.hint}>
                <TileStat value={tile.value} onChangeText={tile.setValue} unit={tile.unit} />
              </StatTile>
            ))}
          </TileGrid>

          <SaveRow error={error} saved={saved} saving={saving} label="Save match windows" onPress={handleSave} />
        </PanelCard>
      )}

      {settings && (
        <View style={styles.gap}>
          <PanelCard
            title="Players per side"
            subtitle="How many people one side of a shared game can hold: players on the field (including the keeper) plus subs. A football venue's own size (5, 7, 8-a-side…) replaces the football number. Rugby uses 7, 15 or 6 for sevens, fifteens or touch."
          >
            <TileGrid>
              {SPORTS.map(({ key, label }) => {
                const limit = { ...DEFAULTS[key], ...(sideLimits[key] ?? {}) };
                const set = (field: 'players' | 'subs', text: string) =>
                  setSideLimits((all) => ({ ...DEFAULTS, ...all, [key]: { ...limit, [field]: Number(text.replace(/\D/g, '')) || 0 } }));
                return (
                  <StatTile key={key} title={`${label} · up to ${limit.players + limit.subs} a side`}>
                    <TileStat subLabel="players" value={String(limit.players)} onChangeText={(t) => set('players', t)} unit="on field" />
                    <TileStat subLabel="subs" value={String(limit.subs)} onChangeText={(t) => set('subs', t)} unit="extra" />
                  </StatTile>
                );
              })}
            </TileGrid>
            <SaveRow error={error} saved={saved} saving={saving} label="Save players per side" onPress={handleSave} />
          </PanelCard>
        </View>
      )}

      {settings && (
        <View style={styles.gap}>
          <PanelCard title="Match codes" subtitle="The venue is paid only after it enters the players' code at the pitch.">
            <TileGrid>
              {codeTiles.map((tile) => (
                <StatTile key={tile.title} title={tile.title} hint={tile.hint}>
                  <TileStat value={tile.value} onChangeText={tile.setValue} unit={tile.unit} />
                </StatTile>
              ))}
            </TileGrid>

            <SaveRow error={error} saved={saved} saving={saving} label="Save match codes" onPress={handleSave} />
          </PanelCard>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: fonts.serif, fontSize: 26, color: colors.text, marginBottom: 4 },
  subtitle: { fontFamily: fonts.sans, fontSize: 13.5, color: colors.textSoft, marginBottom: 26 },
  gap: { marginTop: 24 },
});
