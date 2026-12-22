import React, { type ReactNode } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  type KeyboardTypeOptions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAppTheme } from '../hooks/useAppTheme.ts';

/** 页面容器：标题可选（Tab 页无标题、详情页保留返回栏）；fab 为右下悬浮按钮。 */
export function Screen({ title, children, action, fab }: { title?: string; children: ReactNode; action?: ReactNode; fab?: ReactNode }) {
  const { c, fs, spacing } = useAppTheme();
  const s = makeStyles(c, fs, spacing);
  return (
    <SafeAreaView style={[s.safe, { backgroundColor: c.bg }]} edges={['top']}>
      {title ? (
        <View style={s.header}>
          <Text style={s.h1}>{title}</Text>
          {action}
        </View>
      ) : null}
      <ScrollView contentContainerStyle={[s.content, !title && s.contentNoHeader]} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      {fab ? <View style={s.fab}>{fab}</View> : null}
    </SafeAreaView>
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

export function Row({ children }: { children: ReactNode }) {
  return <View style={styles.row}>{children}</View>;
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
        paddingVertical: 8, paddingHorizontal: 14, borderRadius: radius.lg,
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
      style={{ backgroundColor: c.primary, borderRadius: radius.md, paddingVertical: 14, alignItems: 'center', marginTop: spacing.md, opacity: disabled ? 0.5 : 1 }}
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
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  keyboardType?: KeyboardTypeOptions;
  multiline?: boolean;
}) {
  const { c, fs, radius, spacing } = useAppTheme();
  return (
    <View style={{ marginBottom: spacing.md }}>
      <Text style={{ fontSize: fs(13), color: c.muted, marginBottom: 6 }}>{label}</Text>
      <TextInput
        style={{
          backgroundColor: c.surfaceAlt, borderRadius: radius.sm, borderWidth: 1, borderColor: c.border,
          paddingHorizontal: 12, paddingVertical: 12, color: c.text, fontSize: fs(15),
          minHeight: multiline ? 80 : undefined, textAlignVertical: multiline ? 'top' : undefined,
        }}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={c.muted}
        keyboardType={keyboardType}
        multiline={multiline}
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
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingTop: spacing.md, paddingBottom: spacing.lg },
    h1: { fontSize: fs(22), fontWeight: '600', color: c.text },
    content: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
    contentNoHeader: { paddingTop: spacing.md },
    fab: { position: 'absolute', right: spacing.lg, bottom: spacing.xl },
    card: { backgroundColor: c.surface, borderRadius: r.md, padding: spacing.lg, marginBottom: spacing.md, borderWidth: 1, borderColor: c.border },
    section: { fontSize: fs(14), fontWeight: '600', color: c.muted, marginTop: spacing.lg, marginBottom: spacing.sm },
  });
}
