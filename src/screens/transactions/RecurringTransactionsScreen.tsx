import React, { useState, useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, FlatList } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useAppData } from '../../context/ExpenseContext';
import ArrowLeft from 'lucide-react-native/icons/arrow-left';
import Plus from 'lucide-react-native/icons/plus';
import Trash2 from 'lucide-react-native/icons/trash-2';
import Pause from 'lucide-react-native/icons/pause';
import Play from 'lucide-react-native/icons/play';
import { ConfirmDialog } from '../../components/feedback/ConfirmDialog';
import { EmptyState } from '../../components/feedback/EmptyState';
import { HelpButton } from '../../components/feedback/HelpButton';
import { RecurringTransactionTemplate } from '../../types';
import { RootStackParamList } from '../../navigation/types';
import { useTheme } from '../../context/ThemeContext';
import { ThemeColors } from '../../theme/colors';
import { useTranslation } from '../../context/LanguageContext';
import { formatCadence } from '../../domain/recurring/recurrence';
import { FONT_SIZE, RADIUS, SPACING } from '../../theme/tokens';
import { ThemedSwitch } from '../../components/forms/ThemedSwitch';

const LEAD_DAYS_OPTIONS = [1, 2, 3, 5, 7];

type Props = NativeStackScreenProps<RootStackParamList, 'Recurring'>;

export const RecurringTransactionsScreen = ({ navigation }: Props) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const { recurringTemplates, envelopes, updateRecurringTemplate, deleteRecurringTemplate, formatAmount, settings, updateSettings } = useAppData();
  const [templateToDelete, setTemplateToDelete] = useState<RecurringTransactionTemplate | null>(null);

  const handleToggleActive = async (template: RecurringTransactionTemplate) => {
    await updateRecurringTemplate(template.id, { isActive: !template.isActive });
  };

  const handleDelete = async () => {
    if (!templateToDelete) return;
    await deleteRecurringTemplate(templateToDelete.id);
    setTemplateToDelete(null);
  };

  // Saved values from before the chips (e.g. 4 or 6 days) stay selectable.
  const leadDaysOptions = LEAD_DAYS_OPTIONS.includes(settings.billReminderLeadDays)
    ? LEAD_DAYS_OPTIONS
    : [...LEAD_DAYS_OPTIONS, settings.billReminderLeadDays].sort((a, b) => a - b);

  const reminderCard = recurringTemplates.length > 0 ? (
    <View style={styles.reminderCard}>
      <View style={styles.reminderRow}>
        <View style={styles.toggleTextWrapper}>
          <Text style={styles.reminderTitle}>{t('settings.billReminders')}</Text>
          <Text style={styles.reminderSubtitle}>
            {settings.billRemindersEnabled
              ? t(settings.billReminderLeadDays > 1 ? 'settings.billRemindersOnOther' : 'settings.billRemindersOnOne', { days: settings.billReminderLeadDays })
              : t('settings.billRemindersOff')}
          </Text>
        </View>
        <ThemedSwitch
          accessibilityLabel={t('settings.billReminders')}
          value={settings.billRemindersEnabled}
          onValueChange={() => updateSettings({ billRemindersEnabled: !settings.billRemindersEnabled })}
        />
      </View>
      {settings.billRemindersEnabled && (
        <>
          <View style={styles.reminderDivider} />
          <View style={[styles.reminderRow, styles.reminderRowStacked]}>
            <Text style={styles.leadDaysLabel}>{t('settings.leadDays')}</Text>
            <View style={styles.chips}>
              {leadDaysOptions.map(days => (
                <TouchableOpacity
                  key={days}
                  style={[styles.chip, settings.billReminderLeadDays === days && styles.chipActive]}
                  onPress={() => updateSettings({ billReminderLeadDays: days })}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: settings.billReminderLeadDays === days }}
                >
                  <Text style={[styles.chipText, settings.billReminderLeadDays === days && styles.chipTextActive]}>{t('settings.autoBackupDaysShort', { days })}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </>
      )}
    </View>
  ) : undefined;

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={styles.headerBtn} accessibilityRole="button" accessibilityLabel={t('a11y.back')}>
          <ArrowLeft color={colors.white} size={24} />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>{t('recurring.title')}</Text>
        <HelpButton title="help.recurring.title" body="help.recurring.body" />
      </View>

      <FlatList
        data={recurringTemplates}
        keyExtractor={item => item.id}
        contentContainerStyle={styles.list}
        ListHeaderComponent={reminderCard}
        ListEmptyComponent={
          <EmptyState message={t('recurring.empty')} />
        }
        renderItem={({ item }) => {
          const envelope = envelopes.find(e => e.id === item.envelopeId);
          return (
            <TouchableOpacity accessibilityRole="button"
              style={styles.card}
              activeOpacity={0.8}
              onPress={() => navigation.navigate('CreateRecurringTransaction', { template: item })}
            >
              <View style={styles.cardMain}>
                <Text style={styles.cardTitle}>{envelope?.name ?? t('common.deletedEnvelope')}</Text>
                <Text style={styles.cardSubtitle}>
                  {formatAmount(item.amount, envelope?.currency ?? 'CRC')} · {formatCadence(item, t)}
                </Text>
                <Text style={[styles.statusText, item.isActive ? styles.statusActive : styles.statusPaused]}>
                  {item.isActive ? t('recurring.active') : t('recurring.paused')}
                </Text>
              </View>
              <TouchableOpacity
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={styles.iconBtn}
                onPress={() => handleToggleActive(item)}
                accessibilityRole="button"
                accessibilityLabel={item.isActive ? t('a11y.pause') : t('a11y.resume')}
              >
                {item.isActive ? (
                  <Pause color={colors.secondaryText} size={20} />
                ) : (
                  <Play color={colors.green} size={20} />
                )}
              </TouchableOpacity>
              <TouchableOpacity
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} style={styles.iconBtn}
                onPress={() => setTemplateToDelete(item)}
                accessibilityRole="button"
                accessibilityLabel={t('recurring.deleteTitle')}
              >
                <Trash2 color={colors.red} size={20} />
              </TouchableOpacity>
            </TouchableOpacity>
          );
        }}
      />

      <TouchableOpacity accessibilityRole="button"
        style={styles.fab}
        activeOpacity={0.85}
        onPress={() => navigation.navigate('CreateRecurringTransaction', {})}
      >
        <Plus color={colors.onAccent} size={20} />
        <Text style={styles.fabText}>{t('recurring.newTemplate')}</Text>
      </TouchableOpacity>

      <ConfirmDialog
        visible={!!templateToDelete}
        title={t('recurring.deleteTitle')}
        message={templateToDelete ? t('recurring.deleteMessage', { name: templateToDelete.description }) : ''}
        confirmLabel={t('common.delete')}
        destructive
        onConfirm={handleDelete}
        onCancel={() => setTemplateToDelete(null)}
      />
    </SafeAreaView>
  );
};

const makeStyles = (colors: ThemeColors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: SPACING.xl, paddingVertical: SPACING.lg },
  headerBtn: { width: 32, height: 32, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { color: colors.white, fontSize: FONT_SIZE.xxl, fontWeight: 'bold' },
  list: { paddingHorizontal: SPACING.xl, paddingBottom: 100 },
  card: {
    flexDirection: 'row', alignItems: 'center', backgroundColor: colors.cardBg,
    borderRadius: RADIUS.xl, padding: SPACING.lg, marginBottom: 14, borderWidth: 1, borderColor: colors.divider,
  },
  cardMain: { flex: 1 },
  cardTitle: { color: colors.white, fontSize: FONT_SIZE.lg, fontWeight: '700', marginBottom: SPACING.xs },
  cardSubtitle: { color: colors.secondaryText, fontSize: FONT_SIZE.md, marginBottom: 6 },
  statusText: { fontSize: FONT_SIZE.xs, fontWeight: '700' },
  statusActive: { color: colors.green },
  statusPaused: { color: colors.secondaryText },
  reminderCard: { backgroundColor: colors.cardBg, borderRadius: RADIUS.xl, marginBottom: 14, borderWidth: 1, borderColor: colors.divider, overflow: 'hidden' },
  reminderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: SPACING.lg },
  reminderRowStacked: { flexDirection: 'column', alignItems: 'flex-start', gap: SPACING.md },
  reminderDivider: { height: 1, backgroundColor: colors.divider },
  toggleTextWrapper: { flex: 1, paddingRight: SPACING.md },
  reminderTitle: { color: colors.white, fontSize: FONT_SIZE.lg, fontWeight: '700', marginBottom: SPACING.xs },
  reminderSubtitle: { color: colors.secondaryText, fontSize: FONT_SIZE.md },
  leadDaysLabel: { color: colors.white, fontSize: FONT_SIZE.base, fontWeight: '600' },
  chips: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', alignSelf: 'stretch', backgroundColor: colors.bg, borderRadius: RADIUS.pill, padding: SPACING.xs },
  chip: { minWidth: 38, minHeight: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 6 },
  chipActive: { backgroundColor: colors.green },
  chipTextActive: { color: colors.onAccent },
  chipText: { color: colors.white, fontSize: FONT_SIZE.base, fontWeight: '700', minWidth: 26, textAlign: 'center' },
  iconBtn: { width: 36, height: 36, justifyContent: 'center', alignItems: 'center', marginLeft: SPACING.xs },
  fab: {
    position: 'absolute', bottom: 24, alignSelf: 'center',
    flexDirection: 'row', alignItems: 'center', gap: SPACING.sm,
    backgroundColor: colors.green, borderRadius: 28, paddingVertical: 14, paddingHorizontal: 22,
  },
  fabText: { color: colors.onAccent, fontSize: FONT_SIZE.base, fontWeight: '700' },
});
