import React, { useState, type ReactNode } from 'react';
import { router } from 'expo-router';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppTheme } from '../hooks/useAppTheme.ts';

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
          <Text style={s.backText}>‹ 返回</Text>
        </TouchableOpacity>
      ) : null}
      <ScrollView contentContainerStyle={[s.content, contentStyle]} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      {fab ? <View style={s.fab}>{fab}</View> : null}
    </SafeAreaView>
  );
}

/** 默认收起的卡片：标题行显示摘要，点击展开详细内容。 */
export function CollapsibleCard({ title, subtitle, children }: {
  title: string;
  subtitle?: string;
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
        <View style={{ flex: 1 }}>
          <Text style={s.collapsibleTitle}>{title}</Text>
          {subtitle ? <Text style={s.collapsibleSubtitle} numberOfLines={1}>{subtitle}</Text> : null}
        </View>
        <Text style={s.collapsibleArrow}>{open ? '⌄' : '›'}</Text>
      </TouchableOpacity>
      {open ? <View style={s.collapsibleBody}>{children}</View> : null}
    </View>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: object }) {
  const { c, fs, spacing, radius } = useAppTheme();
  const s = makeStyles(c, fs, spacing, radius);
  return <View style={[s.card, style]}>{children}</View>;
}

export function SectionTitle({ children }: { children: ReactNode }) {
  const { c, fs, spacing } = useAppTheme();
  const s = makeStyles(c, fs, spacing);
  return <Text style={s.section}>{children}</Text>;
}

export function Row({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

export function Chip({
  label,
  selected = false,
  onPress,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
}) {
  const { c, fs, radius, spacing } = useAppTheme();
  return (
    <TouchableOpacity
      style={{
        paddingVertical: 6, paddingHorizontal: 12, borderRadius: radius.lg,
        backgroundColor: selected ? c.primary : c.surfaceAlt,
        borderWidth: 1, borderColor: selected ? c.primary : c.border,
      }}
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole="button"
    >
      <Text style={{ fontSize: fs(14), color: selected ? c.onPrimary : c.muted, fontWeight: selected ? '600' : '400' }}>{label}</Text>
    </TouchableOpacity>
  );
}

export function PrimaryButton({ title, onPress, disabled = false }: { title: string; onPress: () => void; disabled?: boolean }) {
  const { c, fs, radius, spacing } = useAppTheme();
  return (
    <TouchableOpacity
      style={{ backgroundColor: c.primary, borderRadius: radius.md, paddingVertical: 11, alignItems: 'center', marginTop: spacing.sm, opacity: disabled ? 0.5 : 1 }}
      onPress={onPress}
      disabled={disabled}
    >
      <Text style={{ color: c.onPrimary, fontSize: fs(16), fontWeight: '600' }}>{title}</Text>
    </TouchableOpacity>
  );
}

export function GhostButton({ title, onPress, danger = false }: { title: string; onPress: () => void; danger?: boolean }) {
  const { c, fs, radius } = useAppTheme();
  const tint = danger ? c.danger : c.muted;
  return (
    <TouchableOpacity
      style={{ paddingVertical: 10, paddingHorizontal: 14, borderRadius: radius.sm, borderWidth: 1, borderColor: tint }}
      onPress={onPress}
    >
      <Text style={{ color: tint, fontSize: fs(14) }}>{title}</Text>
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
          paddingHorizontal: compact ? 10 : 12, paddingVertical: compact ? 4 : 8,
          color: c.text, fontSize: fs(compact ? 14 : 15),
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

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'success' | 'warning' | 'danger' | 'primary' }) {
  const { c, fs, radius } = useAppTheme();
  const palette = {
    neutral: c.surfaceAlt,
    success: c.success,
    warning: c.warning,
    danger: c.danger,
    primary: c.primary,
  };
  return (
    <View style={{ backgroundColor: palette[tone], borderRadius: radius.sm, paddingHorizontal: 8, paddingVertical: 4 }}>
      <Text style={{ color: c.onPrimary, fontSize: fs(12), fontWeight: '600' }}>{label}</Text>
    </View>
  );
}

export function EmptyState({ text }: { text: string }) {
  const { c, fs } = useAppTheme();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 48 }}>
      <Text style={{ color: c.muted, fontSize: fs(14) }}>{text}</Text>
    </View>
  );
}

export function Loading() {
  const { c } = useAppTheme();
  return <ActivityIndicator color={c.primary} style={styles.loading} />;
}

/** 静态样式仅保留与主题无关的 layout（row / loading）。 */
const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  loading: { marginVertical: 24 },
});

/** 与主题相关的样式按当前色板生成，避免模块级固化配色。 */
function makeStyles(c: ReturnType<typeof useAppTheme>['c'], fs: (n: number) => number, spacing: { xs: number; sm: number; md: number; lg: number; xl: number }, radius?: { sm: number; md: number; lg: number }) {
  const r = radius ?? { sm: 8, md: 12, lg: 16 };
  return StyleSheet.create({
    safe: { flex: 1 },
    backRow: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, alignSelf: 'flex-start' },
    backText: { color: c.primary, fontSize: fs(14), fontWeight: '600' },
    content: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xl },
    fab: { position: 'absolute', right: spacing.lg, bottom: spacing.xl },
    card: { backgroundColor: c.surface, borderRadius: r.md, padding: spacing.lg, marginBottom: spacing.md, borderWidth: 1, borderColor: c.border },
    collapsibleHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    collapsibleTitle: { color: c.text, fontSize: fs(16), fontWeight: '600' },
    collapsibleSubtitle: { color: c.muted, fontSize: fs(12), marginTop: 2 },
    collapsibleArrow: { color: c.primary, fontSize: fs(22), marginLeft: spacing.sm },
    collapsibleBody: { marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: c.border },
    section: { fontSize: fs(14), fontWeight: '600', color: c.muted, marginTop: spacing.md, marginBottom: spacing.sm },
  });
}
