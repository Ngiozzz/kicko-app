import { useEffect, useRef, useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors, fonts, radius } from '@kicko/shared';
import { SportIcon, Sport } from './SportIcon';

// Venue photos on the public venue page: a gallery that only draws the
// frames it has photos for, where every photo opens a full-screen viewer
// (arrows, swipe, keyboard, thumbnails). No photos → one quiet banner.
export function VenuePhotos({ photos, sport, narrow, venueName }: { photos: string[]; sport: Sport; narrow: boolean; venueName: string }) {
  const [viewing, setViewing] = useState<number | null>(null);

  if (photos.length === 0) {
    return (
      <View style={styles.noPhotos}>
        <SportIcon sport={sport} size={28} />
        <Text style={styles.noPhotosText}>No photos yet</Text>
      </View>
    );
  }

  const cell = (i: number, style: object, extra?: React.ReactNode) => (
    <Pressable
      key={i}
      onPress={() => setViewing(i)}
      accessibilityRole="button"
      accessibilityLabel={`View photo ${i + 1} of ${photos.length}`}
      style={[style, styles.cell]}
    >
      <Image source={{ uri: photos[i] }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      {extra}
    </Pressable>
  );

  // Phones and single-photo venues: one big photo with a count badge.
  // Wider screens: main photo plus up to two side photos, the last one
  // showing "+N" when there are more than fit.
  const countBadge = photos.length > 1 && (
    <View style={styles.badge}>
      <Text style={styles.badgeText}>1 / {photos.length} · View all</Text>
    </View>
  );
  const moreOverlay = photos.length > 3 && (
    <View style={styles.more}>
      <Text style={styles.moreText}>+{photos.length - 3}</Text>
    </View>
  );

  return (
    <>
      {photos.length === 1 || narrow ? (
        <View style={[styles.gallery, narrow && styles.galleryNarrow]}>{cell(0, styles.main, countBadge)}</View>
      ) : (
        <View style={styles.gallery}>
          {cell(0, styles.main)}
          <View style={styles.side}>
            {cell(1, styles.sideCell)}
            {photos[2] && cell(2, styles.sideCell, moreOverlay)}
          </View>
        </View>
      )}
      {viewing !== null && <PhotoViewer photos={photos} index={viewing} onIndex={setViewing} onClose={() => setViewing(null)} venueName={venueName} />}
    </>
  );
}

function PhotoViewer({ photos, index, onIndex, onClose, venueName }: { photos: string[]; index: number; onIndex: (i: number) => void; onClose: () => void; venueName: string }) {
  const n = photos.length;
  const go = (d: 1 | -1) => onIndex((index + d + n) % n);
  const touchX = useRef<number | null>(null);

  // Keyboard on desktop: arrows to move, Escape to close.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' && n > 1) onIndex((index + 1) % n);
      else if (e.key === 'ArrowLeft' && n > 1) onIndex((index - 1 + n) % n);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, n, onClose, onIndex]);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.viewer}>
        <View style={styles.viewerTop}>
          <Text style={styles.viewerTitle} numberOfLines={1}>
            {venueName}
            {n > 1 ? `  ·  ${index + 1} / ${n}` : ''}
          </Text>
          <Pressable onPress={onClose} accessibilityLabel="Close photos" style={styles.iconBtn}>
            <Icon d="M6 6l12 12M18 6L6 18" />
          </Pressable>
        </View>

        {/* Swipe left/right on phones (50px threshold). */}
        <View
          style={styles.stage}
          onTouchStart={(e) => (touchX.current = e.nativeEvent.pageX)}
          onTouchEnd={(e) => {
            if (touchX.current === null || n < 2) return;
            const dx = e.nativeEvent.pageX - touchX.current;
            touchX.current = null;
            if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
          }}
        >
          <Image source={{ uri: photos[index] }} style={styles.stageImg} resizeMode="contain" accessibilityLabel={`${venueName}, photo ${index + 1} of ${n}`} />
          {n > 1 && (
            <>
              <Pressable onPress={() => go(-1)} accessibilityLabel="Previous photo" style={[styles.iconBtn, styles.arrow, styles.arrowLeft]}>
                <Icon d="M15 5l-7 7 7 7" />
              </Pressable>
              <Pressable onPress={() => go(1)} accessibilityLabel="Next photo" style={[styles.iconBtn, styles.arrow, styles.arrowRight]}>
                <Icon d="M9 5l7 7-7 7" />
              </Pressable>
            </>
          )}
        </View>

        {n > 1 && (
          <View style={styles.thumbs}>
            {photos.map((uri, i) => (
              <Pressable key={uri + i} onPress={() => onIndex(i)} accessibilityLabel={`Show photo ${i + 1}`} style={[styles.thumb, i === index && styles.thumbActive]}>
                <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
              </Pressable>
            ))}
          </View>
        )}
      </View>
    </Modal>
  );
}

function Icon({ d }: { d: string }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Path d={d} stroke="#fff" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

const styles = StyleSheet.create({
  noPhotos: { height: 110, borderRadius: 20, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 24 },
  noPhotosText: { fontFamily: fonts.sans, fontSize: 12.5, color: colors.textSoft },

  gallery: { flexDirection: 'row', gap: 12, height: 320, marginBottom: 28 },
  galleryNarrow: { height: 220, marginBottom: 20 },
  cell: { overflow: 'hidden', backgroundColor: colors.surface2, cursor: 'zoom-in' } as any,
  main: { flex: 1.6, borderRadius: 20 },
  side: { flex: 1, gap: 12 },
  sideCell: { flex: 1, borderRadius: 16 },

  badge: { position: 'absolute', right: 12, bottom: 12, backgroundColor: 'rgba(0,0,0,0.62)', borderRadius: radius.pill, paddingVertical: 6, paddingHorizontal: 12 },
  badgeText: { fontFamily: fonts.sansSemiBold, fontSize: 12, color: '#fff' },
  more: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  moreText: { fontFamily: fonts.sansBold, fontSize: 22, color: '#fff' },

  viewer: { flex: 1, backgroundColor: 'rgba(8,9,11,0.96)' },
  viewerTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12, gap: 12 },
  viewerTitle: { flex: 1, fontFamily: fonts.sansSemiBold, fontSize: 14, color: '#fff' },
  stage: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  stageImg: { width: '100%', height: '100%' },
  iconBtn: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.12)' },
  arrow: { position: 'absolute', top: '50%', marginTop: -21 } as any,
  arrowLeft: { left: 12 },
  arrowRight: { right: 12 },
  thumbs: { flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: 8, padding: 14 },
  thumb: { width: 56, height: 42, borderRadius: 8, overflow: 'hidden', opacity: 0.5, borderWidth: 2, borderColor: 'transparent' },
  thumbActive: { opacity: 1, borderColor: colors.accent },
});
