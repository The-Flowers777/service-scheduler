import React, { useState, type ReactNode } from 'react';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ActivityIndicator,
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppTheme } from '../hooks/useAppTheme.ts';

type IconName = keyof typeof Ionicons.glyphMap;

/** 页面容器：全 App 无顶部标题行；详情页通过 back 显示极简返回入口；fab 为右下悬浮按钮。 */
export function Screen({ children, back = false, fab, contentStyle }: {
  children: ReactNode;
  back?: boolean;
  fab?: ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
}) {
  const { c, fs, spacing } = useAppTheme();
  const s = makeStyles(c, fs, spacing);
  return (
    <SafeAreaView style={[s.safe, { backgroundColor: c.bg }]} edges={['top']}>
      {back ? (
        <TouchableOpacity style={s.backRow} onPress={() => router.back()} accessibilityRole="button">
          <Ionicons name="chevron-back" size={fs(18)} color={c.primary} />
          <Text style={s.backText}>返回</Text>
        </TouchableOpacity>
      ) : null}
      <ScrollView contentContainerStyle={[s.content, contentStyle]} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      {fab ? <View style={s.fab}>{fab}</View> : null}
    </SafeAreaView>
  );
}

/** 带图标的分组标题，用于设置页等模块分区 */
export function GroupTitle({ icon, title }: { icon?: IconName; title: string }) {
  const { c, fs, spacing } = useAppTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.lg, marginBottom: spacing.sm }}>
      {icon ? <Ionicons name={icon} size={fs(15)} color={c.accent} /> : null}
      <Text style={{ fontSize: fs(13), fontWeight: '600', color: c.muted, letterSpacing: 0.4 }}>{title}</Text>
    </View>
  );
}

/** 默认收起的卡片：标题行显示摘要与图标，点击展开详细内容。 */
export function CollapsibleCard({ title, subtitle, icon, children }: {
  title: string;
  subtitle?: string;
  icon?: IconName;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const { c, fs, spacing, radius } = useAppTheme();
  const s = makeStyles(c, fs, spacing, radius);
  return (
    <View style={s.card}>
      <TouchableOpacity
        style={s.collapsibleHeader}
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        {icon ? (
          <View style={s.iconBox}>
            <Ionicons name={icon} size={fs(18)} color={c.primary} />
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <Text style={s.collapsibleTitle}>{title}</Text>
          {subtitle ? <Text style={s.collapsibleSubtitle} numberOfLines={1}>{subtitle}</Text> : null}
        </View>
        <Ionicons name={open ? 'chevron-down' : 'chevron-forward'} size={fs(18)} color={c.primary} />
      </TouchableOpacity>
      {open ? <View style={s.collapsibleBody}>{children}</View> : null}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { c, fs, spacing, radius } = useAppTheme();
  const s = makeStyles(c, fs, spacing, radius);
  return <View style={[s.card, style]}>{children}</View>;
}

export function SectionTitle({ children, icon }: { children: ReactNode; icon?: IconName }) {
  const { c, fs, spacing } = useAppTheme();
  const s = makeStyles(c, fs, spacing);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: spacing.md, marginBottom: spacing.sm }}>
      {icon ? <Ionicons name={icon} size={fs(15)} color={c.accent} /> : null}
      <Text style={s.section}>{children}</Text>
    </View>
  );
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

export function Chip({
  label,
  selected = false,
  onPress,
  icon,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: IconName;
}) {
  const { c, fs, radius } = useAppTheme();
  return (
    <TouchableOpacity
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 4,
        paddingVertical: 7, paddingHorizontal: 13, borderRadius: radius.lg,
        backgroundColor: selected ? c.primary : c.surfaceAlt,
        borderWidth: 1, borderColor: selected ? c.primary : c.border,
      }}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
    >
      {icon ? <Ionicons name={icon} size={fs(13)} color={selected ? c.onPrimary : c.muted} /> : null}
      <Text style={{ fontSize: fs(14), color: selected ? c.onPrimary : c.muted, fontWeight: selected ? '600' : '400' }}>{label}</Text>
    </TouchableOpacity>
  );
}

export function PrimaryButton({ title, onPress, disabled = false, icon }: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  icon?: IconName;
}) {
  const { c, fs, radius, spacing } = useAppTheme();
  return (
    <TouchableOpacity
      style={{ borderRadius: radius.md, overflow: 'hidden', marginTop: spacing.sm, opacity: disabled ? 0.5 : 1 }}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
    >
      <LinearGradient
        colors={[c.primary, c.primaryEnd]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={{ flexDirection: 'row', paddingVertical: 12, alignItems: 'center', justifyContent: 'center', gap: 6 }}
      >
        {icon ? <Ionicons name={icon} size={fs(16)} color={c.onPrimary} /> : null}
        <Text style={{ color: c.onPrimary, fontSize: fs(16), fontWeight: '600' }}>{title}</Text>
      </LinearGradient>
    </TouchableOpacity>
  );
}

export function GhostButton({ title, onPress, danger = false, icon }: {
  title: string;
  onPress: () => void;
  danger?: boolean;
  icon?: IconName;
}) {
  const { c, fs, radius } = useAppTheme();
  const tint = danger ? c.danger : c.primary;
  return (
    <TouchableOpacity
      style={{
        flexDirection: 'row', alignItems: 'center', gap: 4,
        paddingVertical: 9, paddingHorizontal: 13, borderRadius: radius.sm,
        borderWidth: 1, borderColor: danger ? c.dangerSoft : c.border,
        backgroundColor: danger ? c.dangerSoft : c.surfaceAlt,
      }}
      onPress={onPress}
      accessibilityRole="button"
    >
      {icon ? <Ionicons name={icon} size={fs(14)} color={tint} /> : null}
      <Text style={{ color: tint, fontSize: fs(14), fontWeight: '500' }}>{title}</Text>
    </TouchableOpacity>
  );
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  keyboardType,
  multiline = false,
  compact = false,
  style,
  secure = false,
  autoCapitalize,
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  multiline?: boolean;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
  secure?: boolean;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
}) {
  const { c, fs, radius, spacing } = useAppTheme();
  return (
    <View style={[{ marginBottom: compact ? spacing.sm : spacing.md }, style]}>
      <Text style={{ fontSize: fs(compact ? 12 : 13), color: c.muted, marginBottom: compact ? 2 : 6 }}>{label}</Text>
      <TextInput
        style={{
          backgroundColor: c.surfaceAlt, borderRadius: radius.sm, borderWidth: 1, borderColor: c.border,
          paddingHorizontal: compact ? 10 : 12, paddingVertical: compact ? 5 : 8,
          color: c.text, fontSize: fs(compact ? 14 : 15),
          lineHeight: fs(compact ? 20 : 22),
          includeFontPadding: false,
          minHeight: multiline ? (compact ? 64 : 80) : (compact ? 38 : 44),
          textAlignVertical: 'center',
        }}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={c.muted}
        keyboardType={keyboardType}
        multiline={multiline}
        secureTextEntry={secure}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
      />
    </View>
  );
}

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'primary' | 'accent' }) {
  const { c, fs, radius } = useAppTheme();
  const stylesByTone = {
    neutral: { bg: c.surfaceAlt, fg: c.muted },
    success: { bg: c.successSoft, fg: c.success },
    warning: { bg: c.warningSoft, fg: c.warning },
    danger: { bg: c.dangerSoft, fg: c.danger },
    primary: { bg: c.primarySoft, fg: c.primary },
    accent: { bg: c.accentSoft, fg: c.accent },
  };
  const { bg, fg } = stylesByTone[tone];
  return (
    <View style={{ backgroundColor: bg, borderRadius: radius.sm, paddingHorizontal: 9, paddingVertical: 4 }}>
      <Text style={{ color: fg, fontSize: fs(12), fontWeight: '600' }}>{label}</Text>
    </View>
  );
}

export function EmptyState({ text, icon = 'calendar-clear-outline' }: { text: string; icon?: IconName }) {
  const { c, fs } = useAppTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 42, gap: 8 }}>
      <Ionicons name={icon} size={fs(32)} color={c.muted} />
      <Text style={{ color: c.muted, fontSize: fs(14) }}>{text}</Text>
    </View>
  );
}

export function Loading() {
  const { c } = useAppTheme();
  return <ActivityIndicator color={c.primary} style={styles.loading} />;
}

/** 拉起系统拨号盘；只保留数字与 +，失败时给出明确提示。 */
export async function callPhone(phone: string): Promise<void> {
  const digits = (phone ?? '').replace(/[^\d+]/g, '');
  if (!digits) return;
  try {
    await Linking.openURL(`tel:${digits}`);
  } catch {
    Alert.alert('无法拨号', '当前设备不支持拨打电话，请手动复制号码');
  }
}

/** 可点击拨号的电话展示组件；无号码时显示占位文本。 */
export function PhoneLink({ phone, label, style }: {
  phone: string | null | undefined;
  label?: string;
  style?: StyleProp<TextStyle>;
}) {
  const { c, fs } = useAppTheme();
  const digits = (phone ?? '').replace(/[^\d+]/g, '');
  if (!digits) return <Text style={[style, { color: c.muted }]}>{label ?? '未填电话'}</Text>;
  return (
    <TouchableOpacity
      style={{ flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 5 }}
      onPress={() => { void callPhone(phone ?? ''); }}
      accessibilityRole="button"
      accessibilityLabel={`拨打 ${digits}`}
    >
      <Ionicons name="call-outline" size={fs(14)} color={c.primary} />
      <Text style={[style, { color: c.primary, fontWeight: '600' }]}>{label ?? phone}</Text>
    </TouchableOpacity>
  );
}

/** 全 App 统一的右下悬浮加号（渐变 + Ionicons），避免各页面样式漂移。 */
export function Fab({ onPress, label = '记预约', icon = 'add' }: {
  onPress: () => void;
  label?: string;
  icon?: IconName;
}) {
  const { c, fs } = useAppTheme();
  return (
    <TouchableOpacity
      style={{
        width: 56, height: 56, borderRadius: 28, overflow: 'hidden',
        shadowColor: c.shadow, shadowOpacity: 0.25,
        shadowOffset: { width: 0, height: 4 }, shadowRadius: 10, elevation: 6,
      }}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <LinearGradient
        colors={[c.primary, c.primaryEnd]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ width: 56, height: 56, alignItems: 'center', justifyContent: 'center' }}
      >
        <Ionicons name={icon} size={fs(30)} color={c.onPrimary} />
      </LinearGradient>
    </TouchableOpacity>
  );
}

/** 静态样式仅保留与主题无关的 layout（row / loading）。 */
const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  loading: { marginVertical: 24 },
});

/** 与主题相关的样式按当前色板生成，避免模块级固化配色。 */
function makeStyles(c: ReturnType<typeof useAppTheme>['c'], fs: (n: number) => number, spacing: { xs: number; sm: number; md: number; lg: number; xl: number }, radius?: { sm: number; md: number; lg: number }) {
  const r = radius ?? { sm: 8, md: 14, lg: 18 };
  return StyleSheet.create({
    safe: { flex: 1 },
    backRow: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: spacing.lg, paddingTop: spacing.sm, alignSelf: 'flex-start' },
    backText: { color: c.primary, fontSize: fs(14), fontWeight: '600' },
    content: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xl },
    fab: { position: 'absolute', right: spacing.lg, bottom: spacing.xl },
    card: {
      backgroundColor: c.surface, borderRadius: r.md, padding: spacing.lg,
      marginBottom: spacing.md, borderWidth: 1, borderColor: c.border,
      shadowColor: c.shadow, shadowOpacity: 0.06, shadowOffset: { width: 0, height: 2 },
      shadowRadius: 8, elevation: 2,
    },
    iconBox: { width: 34, height: 34, borderRadius: 10, backgroundColor: c.primarySoft, alignItems: 'center', justifyContent: 'center', marginRight: spacing.sm },
    collapsibleHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    collapsibleTitle: { color: c.text, fontSize: fs(16), fontWeight: '600' },
    collapsibleSubtitle: { color: c.muted, fontSize: fs(12), marginTop: 2 },
    collapsibleBody: { marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: c.border },
    section: { fontSize: fs(14), fontWeight: '600', color: c.muted },
  });
}
