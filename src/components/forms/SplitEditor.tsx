import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import Equal from 'lucide-react-native/icons/equal';
import Plus from 'lucide-react-native/icons/plus';
import X from 'lucide-react-native/icons/x';
import { Dropdown } from './Dropdown';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors } from '../../theme/colors';
import { useTranslation } from '../../context/LanguageContext';
import { Currency, Envelope, TransactionCategory } from '../../types';
import { formatCurrency } from '../../domain/shared/formatCurrency';
import { getUnallocated, parseAmount, splitEqually, toInputString } from '../../domain/budget/allocation';
import { FONT_SIZE, RADIUS, SPACING } from '../../theme/tokens';

export interface SplitPart {
  key: string;
  envelopeId: string;
  categoryId: string;
  amountStr: string;
}

interface SplitEditorProps {
  parts: SplitPart[];
  onChange: (parts: SplitPart[]) => void;
  total: number;
  currency: Currency;
  /** Envelopes a part may be charged to (same currency, not debts). */
  envelopes: Envelope[];
  categories: TransactionCategory[];
}

let keyCounter = 0;
export const newSplitPart = (envelopeId: string, categoryId: string, amountStr = ''): SplitPart => ({
  key: `part-${Date.now()}-${keyCounter++}`,
  envelopeId,
  categoryId,
  amountStr,
});

export const SplitEditor: React.FC<SplitEditorProps> = ({ parts, onChange, total, currency, envelopes, categories }) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const styles = useMemo(() => makeStyles(colors), [colors]);

  // After pressing "split equally", keep amounts equal while parts or the total change; a manual edit turns it off.
  const [autoEqual, setAutoEqual] = useState(false);
  const applyEqual = (list: SplitPart[]) => {
    const amounts = splitEqually(total, list.length);
    return list.map((p, i) => ({ ...p, amountStr: toInputString(amounts[i]) }));
  };
  const partsCount = parts.length;
  useEffect(() => {
    if (autoEqual && total > 0) onChange(applyEqual(parts));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total, partsCount, autoEqual]);

  const unallocated = getUnallocated(total, parts.map(p => parseAmount(p.amountStr)));
  const update = (key: string, patch: Partial<SplitPart>) =>
    onChange(parts.map(p => (p.key === key ? { ...p, ...patch } : p)));
  const equalDisabled = total <= 0;

  return (
    <View style={styles.container}>
      <TouchableOpacity
        style={[styles.equalBtn, equalDisabled && styles.equalBtnDisabled]}
        onPress={() => { setAutoEqual(true); onChange(applyEqual(parts)); }}
        disabled={equalDisabled}
        accessibilityRole="button"
        accessibilityState={{ disabled: equalDisabled }}
      >
        <Equal color={colors.onAccent} size={18} />
        <Text style={styles.equalText}>{t('split.equal')}</Text>
      </TouchableOpacity>
      {equalDisabled && <Text style={styles.equalHint}>{t('split.equalHint')}</Text>}

      {parts.map((part, i) => (
        <View key={part.key} style={styles.part}>
          <View style={styles.partHeader}>
            <Text style={styles.partTitle}>{t('split.part', { n: i + 1 })}</Text>
            {parts.length > 2 && (
              <TouchableOpacity
                onPress={() => onChange(parts.filter(p => p.key !== part.key))}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                accessibilityRole="button"
                accessibilityLabel={t('split.removePart', { n: i + 1 })}
              >
                <X color={colors.secondaryText} size={18} />
              </TouchableOpacity>
            )}
          </View>
          <Dropdown
            label={t('split.envelope')}
            options={envelopes.map(e => ({ label: e.name, value: e.id }))}
            value={part.envelopeId}
            onSelect={(v) => update(part.key, { envelopeId: v })}
          />
          <Dropdown
            label={t('common.category')}
            options={categories.map(c => ({ label: c.name, value: c.id }))}
            value={part.categoryId}
            onSelect={(v) => update(part.key, { categoryId: v })}
            placeholder={t('tx.selectCategory')}
          />
          <TextInput
            style={styles.input}
            value={part.amountStr}
            onChangeText={(v) => { setAutoEqual(false); update(part.key, { amountStr: v.replace(/[^0-9.]/g, '') }); }}
            placeholder={t('common.amount')}
            placeholderTextColor={colors.secondaryText}
            keyboardType="numeric"
            accessibilityLabel={t('a11y.splitPartAmount', { n: i + 1 })}
          />
        </View>
      ))}

      <TouchableOpacity accessibilityRole="button" style={styles.addBtn} onPress={() => onChange([...parts, newSplitPart(parts[0]?.envelopeId ?? '', '')])}>
        <Plus color={colors.secondaryText} size={16} />
        <Text style={styles.addText}>{t('split.addPart')}</Text>
      </TouchableOpacity>

      <Text style={[styles.remaining, unallocated !== 0 && { color: colors.red }]}>
        {unallocated === 0
          ? t('split.balanced')
          : unallocated > 0
          ? t('split.missing', { amount: formatCurrency(unallocated, currency) })
          : t('split.over', { amount: formatCurrency(-unallocated, currency) })}
      </Text>
    </View>
  );
};

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { marginBottom: SPACING.lg },
  // Outlined instead of filled: the dropdowns inside are cardBg fields and would vanish on a cardBg panel.
  part: { borderWidth: 1, borderColor: colors.divider, borderRadius: RADIUS.lg, padding: 14, marginBottom: SPACING.md },
  partHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: SPACING.md },
  partTitle: { color: colors.white, fontSize: FONT_SIZE.base, fontWeight: '700' },
  input: { backgroundColor: colors.cardBg, borderRadius: RADIUS.md, padding: SPACING.lg, color: colors.white, fontSize: FONT_SIZE.lg },
  equalBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.sm, backgroundColor: colors.green, borderRadius: RADIUS.md, paddingVertical: SPACING.md, marginBottom: SPACING.md },
  equalBtnDisabled: { opacity: 0.4 },
  equalText: { color: colors.onAccent, fontSize: FONT_SIZE.base, fontWeight: '700' },
  equalHint: { color: colors.secondaryText, fontSize: FONT_SIZE.sm, marginTop: -4, marginBottom: SPACING.md },
  addBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: SPACING.sm },
  addText: { color: colors.secondaryText, fontSize: FONT_SIZE.md, fontWeight: '600' },
  remaining: { color: colors.green, fontSize: FONT_SIZE.md, fontWeight: '600', marginTop: SPACING.xs },
});
