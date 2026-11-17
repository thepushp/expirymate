import React, { useState } from 'react';
import { Linking, Platform, StyleSheet, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import Constants from 'expo-constants';
import { useTranslation } from 'react-i18next';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { Collapsible } from '@/components/Collapsible';
import { ReminderOffsetsPicker } from '@/components/ReminderOffsetsPicker';
import { Screen } from '@/components/Screen';
import { Toggle } from '@/components/Toggle';
import { AppText } from '@/components/Text';
import { sampleProducts } from '@/database/seed';
import { localDateOf } from '@/domain/dates';
import {
  OVERDUE_REPEAT_INTERVAL_DAYS,
  OVERDUE_REPEAT_MAX,
  SUPPORTED_LANGUAGES,
  type ThemePreference,
} from '@/domain/types';
import { useApp } from '@/features/app/AppProvider';
import { LANGUAGE_NAMES } from '@/i18n';
import { useFormat } from '@/i18n/useFormat';
import { spacing } from '@/theme';
import { exportData, importData } from './dataTransfer';

const pad = (n: number) => String(n).padStart(2, '0');

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <AppText variant="label" muted accessibilityRole="header" style={styles.sectionTitle}>
        {title}
      </AppText>
      <Card style={styles.card}>{children}</Card>
    </View>
  );
}

function Stepper({
  label,
  valueText,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  valueText: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
}) {
  const { t } = useTranslation('settings');
  return (
    <View style={styles.stepper}>
      <View style={styles.flex}>
        <AppText variant="subheading">{label}</AppText>
        <AppText muted accessibilityLiveRegion="polite" testID={`${label}-value`}>
          {valueText}
        </AppText>
      </View>
      <Button
        title="−"
        accessibilityLabel={t('stock.decrease', { label })}
        variant="secondary"
        disabled={value <= min}
        onPress={() => onChange(value - 1)}
        style={styles.stepBtn}
      />
      <Button
        title="+"
        accessibilityLabel={t('stock.increase', { label })}
        variant="secondary"
        disabled={value >= max}
        onPress={() => onChange(value + 1)}
        style={styles.stepBtn}
      />
    </View>
  );
}

export function Settings() {
  const app = useApp();
  const { settings } = app;
  const { t } = useTranslation(['settings', 'common']);
  const f = useFormat();
  const [showIosTime, setShowIosTime] = useState(false);

  const timeValue = new Date(2000, 0, 1, settings.reminderHour, settings.reminderMinute);
  const onTime = (d: Date) =>
    void app.updateSettings({ reminderHour: d.getHours(), reminderMinute: d.getMinutes() });
  const openTime = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: timeValue,
        mode: 'time',
        is24Hour: true,
        onChange: (e, d) => {
          if (e.type === 'set' && d) onTime(d);
        },
      });
    } else setShowIosTime((v) => !v);
  };

  return (
    <Screen>
      <Section title={t('settings:reminders.section')}>
        <View style={styles.switchRow}>
          <View style={styles.flex}>
            <AppText variant="subheading">{t('settings:reminders.master')}</AppText>
          </View>
          <Toggle
            testID="notifications-switch"
            accessibilityLabel={t('settings:reminders.master')}
            value={settings.notificationsEnabled}
            onValueChange={(v) => void app.updateSettings({ notificationsEnabled: v })}
          />
        </View>
        {settings.notificationsEnabled ? (
          <>
            <AppText muted testID="permission-status">
              {t('settings:reminders.permission', {
                state: t(`settings:reminders.state.${app.permission}`),
              })}
            </AppText>
            {app.permission === 'undetermined' ? (
              <Button
                title={t('settings:reminders.allow')}
                onPress={() => void app.requestNotificationPermission()}
              />
            ) : null}
            {app.permission === 'denied' ? (
              <Button
                title={t('common:actions.openSettings')}
                variant="secondary"
                onPress={() => void Linking.openSettings()}
              />
            ) : null}

            <View style={styles.switchRow}>
              <View style={styles.flex}>
                <AppText variant="subheading">{t('settings:reminders.time')}</AppText>
                <AppText muted testID="reminder-time">
                  {pad(settings.reminderHour)}:{pad(settings.reminderMinute)}
                </AppText>
              </View>
              <Button
                title={t('common:actions.change')}
                variant="secondary"
                onPress={openTime}
                accessibilityLabel={t('settings:reminders.changeTime')}
              />
            </View>
            {Platform.OS === 'ios' && showIosTime ? (
              <DateTimePicker
                value={timeValue}
                mode="time"
                display="spinner"
                onChange={(_e, d) => d && onTime(d)}
              />
            ) : null}

            <Collapsible title={t('settings:reminders.defaultDays')} testID="default-days">
              <AppText variant="caption" muted>
                {t('settings:reminders.defaultDaysHint')}
              </AppText>
              <ReminderOffsetsPicker
                value={settings.defaultReminderOffsets}
                onChange={(v) => void app.updateSettings({ defaultReminderOffsets: v })}
              />
            </Collapsible>

            <View style={styles.switchRow}>
              <View style={styles.flex}>
                <AppText variant="subheading">{t('settings:reminders.overdue')}</AppText>
                <AppText variant="caption" muted>
                  {t('settings:reminders.overdueHint', {
                    max: OVERDUE_REPEAT_MAX,
                    days: OVERDUE_REPEAT_INTERVAL_DAYS,
                  })}
                </AppText>
              </View>
              <Toggle
                testID="overdue-switch"
                accessibilityLabel={t('settings:reminders.overdue')}
                value={settings.overdueRepeat}
                onValueChange={(v) => void app.updateSettings({ overdueRepeat: v })}
              />
            </View>
          </>
        ) : null}
      </Section>

      <Section title={t('settings:stock.section')}>
        <Stepper
          label={t('settings:stock.warning')}
          valueText={t('settings:stock.warningValue', { count: settings.warningDays })}
          value={settings.warningDays}
          min={1}
          max={60}
          onChange={(n) => void app.updateSettings({ warningDays: n })}
        />
        <Stepper
          label={t('settings:stock.low')}
          valueText={t('settings:stock.lowValue', { value: f.number(settings.lowStockThreshold) })}
          value={settings.lowStockThreshold}
          min={0}
          max={100}
          onChange={(n) => void app.updateSettings({ lowStockThreshold: n })}
        />
      </Section>

      <Section title={t('settings:language.section')}>
        <View style={styles.chips}>
          {SUPPORTED_LANGUAGES.map((code) => (
            <Chip
              key={code}
              testID={`language-${code}`}
              label={LANGUAGE_NAMES[code]}
              accessibilityLabel={t('settings:language.select', { name: LANGUAGE_NAMES[code] })}
              selected={app.language === code}
              onPress={() => void app.updateSettings({ language: code })}
            />
          ))}
        </View>
        <AppText variant="caption" muted>
          {t('settings:language.hint')}
        </AppText>
      </Section>

      <Section title={t('settings:appearance.section')}>
        <View style={styles.chips}>
          {(['system', 'light', 'dark'] as ThemePreference[]).map((theme) => (
            <Chip
              key={theme}
              label={t(`settings:appearance.${theme}`)}
              selected={settings.theme === theme}
              onPress={() => void app.updateSettings({ theme })}
            />
          ))}
        </View>
      </Section>

      <Collapsible title={t('settings:data.section')} testID="data-section">
        <Card style={styles.card}>
          <AppText variant="caption" muted>
            {t('settings:data.explain')}
          </AppText>
          <Button
            title={t('settings:data.exportJson')}
            icon="download-outline"
            variant="secondary"
            onPress={() => void exportData(app, t, 'json')}
          />
          <Button
            title={t('settings:data.exportCsv')}
            icon="grid-outline"
            variant="secondary"
            onPress={() => void exportData(app, t, 'csv')}
          />
          <Button
            title={t('settings:data.import')}
            icon="push-outline"
            variant="secondary"
            onPress={() => void importData(app, t)}
          />
          <AppText variant="caption" muted>
            {t('settings:data.importNote')}
          </AppText>
        </Card>
      </Collapsible>

      <Collapsible title={t('settings:about.section')} testID="about-section">
        <Card style={styles.card}>
          <AppText>
            {t('settings:about.version', { version: Constants.expoConfig?.version ?? '' })}
          </AppText>
          <AppText variant="caption" muted>
            {t('settings:about.disclaimer')}
          </AppText>
          <AppText variant="caption" muted>
            {t('settings:reminders.note')}
          </AppText>
          <AppText variant="caption" muted>
            {t('settings:about.dataCredit')}
          </AppText>
          {__DEV__ ? (
            <Button
              title={t('settings:about.devSample')}
              variant="ghost"
              onPress={() =>
                void app.importProducts(
                  sampleProducts(localDateOf(app.services.now()), app.services.now()),
                  false,
                )
              }
            />
          ) : null}
        </Card>
      </Collapsible>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: { gap: spacing.xs },
  sectionTitle: { paddingHorizontal: spacing.xs },
  card: { gap: spacing.md },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stepBtn: { minWidth: 48, paddingHorizontal: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
