import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, useWindowDimensions, View, type PressableStateCallbackType } from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AcademicIcon, ARRIVES, AppBackdrop, INTERACTIVE_TRANSITION, SealMark, type AcademicIconName } from '@/components/ui/academic-ui';
import { KeyboardScrollView } from '@/components/ui/keyboard';
import { Fonts, Layout, Radius, Spacing, TypeScale } from '@/constants/theme';
import { useAppTheme } from '@/context/theme';

/**
 * Same short fade as tab changes (TabTransition). Native only: on web the Reanimated entering animation
 * can stop part-way and leave the page faded, so the web build uses a CSS entrance instead.
 */
const NATIVE_ENTERING = Platform.OS === 'web' ? undefined : FadeIn.duration(180).reduceMotion(ReduceMotion.System);

const SHIELD = { ios: 'checkmark.shield.fill', android: 'verified_user', web: 'verified_user' } as AcademicIconName;

/** What CAS Assist is and is not, on the brand panel (desktop) or at the foot of the page (phone). */
export function TrustNote({ onDark }: { onDark: boolean }) {
  const { colors } = useAppTheme();
  return (
    <View style={styles.trust}>
      <View style={[styles.trustRow, onDark && styles.centered]}>
        <AcademicIcon name={SHIELD} size={16} color={onDark ? colors.onInk : colors.navy} />
        <Text style={[styles.trustText, onDark && styles.trustTextCentered, { color: onDark ? colors.onInk : colors.textSecondary }]}>
          Your account role is verified securely after sign-in.
        </Text>
      </View>
      <Text style={[styles.footerNote, onDark && styles.textCentered, { color: onDark ? colors.onInk : colors.textSecondary }]}>
        CAS Assist is a department helpdesk. It does not change official university records, grades or enrollment.
      </Text>
    </View>
  );
}

/**
 * Desktop: an ink veil over the page-wide NEU campus photo, with the centred seal and name
 * and the trust note at the foot. The ink overlay keeps the text at full contrast.
 */
function BrandPanel() {
  const { colors } = useAppTheme();
  return (
    <View role="banner" style={styles.brandPanel}>
      <View pointerEvents="none" style={[styles.fill, styles.panelVeil, { backgroundColor: colors.inkPanel }]} />
      <View style={styles.brandStack}>
        <SealMark size={152} />
        <View style={styles.brandStackCopy}>
          <Text style={[styles.brandName, { color: colors.onInk }]}>CAS Assist</Text>
          <Text style={[styles.brandMeta, { color: colors.onInk }]}>College of Arts and Sciences{'\n'}New Era University</Text>
        </View>
      </View>
      <View style={styles.panelFoot}>
        <TrustNote onDark />
      </View>
    </View>
  );
}

function BrandBar() {
  const { colors } = useAppTheme();
  return (
    <View role="banner" style={styles.brandBar}>
      <SealMark size={44} />
      <View style={styles.brandCopy}>
        <Text style={[styles.brandBarName, { color: colors.navy }]}>CAS Assist</Text>
        <Text style={[styles.brandBarMeta, { color: colors.textSecondary }]}>College of Arts and Sciences, New Era University</Text>
      </View>
    </View>
  );
}

/** Returns to the previous signed-out step. */
export function AuthBackLink({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      hitSlop={8}
      style={(state: PressableStateCallbackType & { hovered?: boolean }) => [
        styles.back,
        INTERACTIVE_TRANSITION,
        state.hovered && { backgroundColor: colors.accentSoft },
        state.pressed && styles.pressed,
      ]}>
      <AcademicIcon name={{ ios: 'chevron.left', android: 'arrow_back', web: 'arrow_back' }} size={17} color={colors.accent} />
      <Text style={[styles.backText, { color: colors.accent }]}>{label}</Text>
    </Pressable>
  );
}

/**
 * Every signed-out page. On desktop the brand panel stays where it is while the page beside it changes,
 * so choosing an account type, signing in and registering read as steps of one place. Phones get a
 * compact brand row instead. `step` names the current page; a new step arrives from the top.
 */
export function AuthFrame({ children, step, maxWidth = 460 }: { children: ReactNode; step: string; maxWidth?: number }) {
  const { colors } = useAppTheme();
  const { width } = useWindowDimensions();
  const wide = width >= Layout.wideBreakpoint;

  const page = (
    <KeyboardScrollView
      key={step}
      style={styles.flex}
      contentContainerStyle={wide ? styles.canvasScroll : styles.mobileScroll}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'none'}
      automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
      showsVerticalScrollIndicator={false}>
      {wide ? null : <BrandBar />}
      <Animated.View entering={NATIVE_ENTERING} role="main" style={[styles.column, styles.arrives, { maxWidth }]}>
        {children}
      </Animated.View>
    </KeyboardScrollView>
  );

  return (
    <SafeAreaView style={styles.safe}>
      <AppBackdrop />
      {/* The campus photo (CampusBackdrop, app root) shows through; each surface lays a tinted veil over it. */}
      {wide ? (
        <View style={styles.frame}>
          <BrandPanel />
          <View style={styles.canvas}>
            <View pointerEvents="none" style={[styles.fill, { backgroundColor: colors.pageVeil }]} />
            {page}
          </View>
        </View>
      ) : (
        <>
          <View pointerEvents="none" style={[styles.fill, { backgroundColor: colors.pageVeil }]} />
          {page}
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  flex: { flex: 1 },
  fill: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  frame: { flex: 1, flexDirection: 'row', padding: 12, gap: 10 },
  brandPanel: { width: '32%', minWidth: 320, maxWidth: 420, paddingHorizontal: 40, paddingVertical: 40, borderRadius: Radius.panel, borderCurve: 'continuous', justifyContent: 'space-between', gap: 40, overflow: 'hidden' },
  // The photo shows clearly through the ink panel, softly through the light canvas.
  panelVeil: { opacity: 0.78 },
  panelFoot: { alignItems: 'center' },
  brandStack: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: Spacing.four },
  brandStackCopy: { gap: Spacing.two, alignItems: 'center' },
  brandCopy: { flex: 1, minWidth: 0, gap: 1 },
  brandName: { fontFamily: Fonts.display, fontSize: TypeScale.hero, lineHeight: 48, fontWeight: '600', letterSpacing: -1.2, textAlign: 'center' },
  brandMeta: { fontFamily: Fonts.sans, fontSize: TypeScale.section, lineHeight: 26, textAlign: 'center' },
  brandBar: { flexDirection: 'row', alignItems: 'center', gap: 12, width: '100%', maxWidth: 640, alignSelf: 'center' },
  brandBarName: { fontFamily: Fonts.display, fontSize: TypeScale.section, lineHeight: 22, fontWeight: '600', letterSpacing: -0.2 },
  brandBarMeta: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 17 },
  canvas: { flex: 1, borderRadius: Radius.panel, borderCurve: 'continuous', overflow: 'hidden' },
  canvasScroll: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 64, paddingVertical: 56 },
  mobileScroll: { flexGrow: 1, padding: Spacing.three, paddingTop: Spacing.four, paddingBottom: Spacing.five, gap: Spacing.four },
  column: { width: '100%', alignSelf: 'center', gap: Spacing.four },
  arrives: ARRIVES,
  back: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, minHeight: 36, marginLeft: -10, paddingLeft: 8, paddingRight: 12, borderRadius: Radius.pill },
  backText: { fontFamily: Fonts.sans, fontSize: TypeScale.small, lineHeight: 20, fontWeight: '600' },
  pressed: { transform: [{ scale: 0.97 }] },
  centered: { justifyContent: 'center' },
  textCentered: { textAlign: 'center' },
  trust: { gap: Spacing.two },
  trustRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  trustText: { flex: 1, fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 19, fontWeight: '500' },
  trustTextCentered: { flexGrow: 0, flexShrink: 1, flexBasis: 'auto' },
  footerNote: { fontFamily: Fonts.sans, fontSize: TypeScale.caption, lineHeight: 19 },
});
