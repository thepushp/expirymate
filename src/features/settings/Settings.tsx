import React, { useState } from 'react';
import { Linking, Platform, StyleSheet, Switch, View } from 'react-native';
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import Constants from 'expo-constants';

import { Button } from '@/components/Button';
import { Card } from '@/components/Card';
import { Chip } from '@/components/Chip';
import { ReminderOffsetsPicker } from '@/components/ReminderOffsetsPicker';
import { Screen } from '@/components/Screen';
import { AppText } from '@/components/Text';
import { sampleProducts } from '@/database/seed';
import { localDateOf } from '@/domain/dates';
import {
  OVERDUE_REPEAT_INTERVAL_DAYS,
  OVERDUE_REPEAT_MAX,
  type ThemePreference,
} from '@/domain/types';
import { useApp } from '@/features/app/AppProvider';
import { spacing } from '@/theme';
import { exportData, importData } from './dataTransfer';

const pad = (n: number) => String(n).padStart(2, '0');

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <AppText variant="heading" accessibilityRole="header">
        {title}
      </AppText>
      <Card style={styles.card}>{children}</Card>
    </View>
  );
}

function Stepper({
  label,
  value,
  min,
  max,
  onChange,
  suffix,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (n: number) => void;
  suffix: string;
}) {
  return (
    <View style={styles.stepper}>
      <View style={styles.flex}>
        <AppText variant="subheading">{label}</AppText>
        <AppText muted accessibilityLiveRegion="polite" testID={`${label}-value`}>
          {value} {suffix}
        </AppText>
      </View>
      <Button
        title="−"
        accessibilityLabel={`Decrease ${label}`}
        variant="secondary"
        disabled={value <= min}
        onPress={() => onChange(value - 1)}
        style={styles.stepBtn}
      />
      <Button
        title="+"
        accessibilityLabel={`Increase ${label}`}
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

  const permissionText = {
    granted: 'Allowed by your phone',
    denied: 'Blocked in phone settings',
    undetermined: 'Not requested yet',
  }[app.permission];

  return (
    <Screen>
      <Section title="Reminders">
        <View style={styles.switchRow}>
          <View style={styles.flex}>
            <AppText variant="subheading">Expiry reminders</AppText>
            <AppText muted>Turn all reminders on or off.</AppText>
          </View>
          <Switch
            testID="notifications-switch"
            accessibilityLabel="Expiry reminders"
            value={settings.notificationsEnabled}
            onValueChange={(v) => void app.updateSettings({ notificationsEnabled: v })}
          />
        </View>
        {settings.notificationsEnabled ? (
          <>
            <AppText muted testID="permission-status">
              Phone permission: {permissionText}
            </AppText>
            {app.permission === 'undetermined' ? (
              <Button
                title="Allow notifications"
                onPress={() => void app.requestNotificationPermission()}
              />
            ) : null}
            {app.permission === 'denied' ? (
              <Button
                title="Open phone settings"
                variant="secondary"
                onPress={() => void Linking.openSettings()}
              />
            ) : null}

            <AppText variant="subheading">Default reminder days</AppText>
            <AppText variant="caption" muted>
              Used for new products. Existing products keep their own reminders.
            </AppText>
            <ReminderOffsetsPicker
              value={settings.defaultReminderOffsets}
              onChange={(v) => void app.updateSettings({ defaultReminderOffsets: v })}
            />

            <View style={styles.switchRow}>
              <View style={styles.flex}>
                <AppText variant="subheading">Reminder time</AppText>
                <AppText muted testID="reminder-time">
                  {pad(settings.reminderHour)}:{pad(settings.reminderMinute)}
                </AppText>
              </View>
              <Button
                title="Change"
                variant="secondary"
                onPress={openTime}
                accessibilityLabel="Change reminder time"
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

            <View style={styles.switchRow}>
              <View style={styles.flex}>
                <AppText variant="subheading">Remind again after expiry</AppText>
                <AppText variant="caption" muted>
                  Up to {OVERDUE_REPEAT_MAX} extra reminders, {OVERDUE_REPEAT_INTERVAL_DAYS} days
                  apart. Off by default. Expired products always appear in the Expired tab.
                </AppText>
              </View>
              <Switch
                testID="overdue-switch"
                accessibilityLabel="Remind again after expiry"
                value={settings.overdueRepeat}
                onValueChange={(v) => void app.updateSettings({ overdueRepeat: v })}
              />
            </View>
          </>
        ) : null}
        <AppText variant="caption" muted>
          Reminders are scheduled on your phone. Android may delay them to save battery, and some
          phones restrict background alerts for apps you rarely open.
        </AppText>
      </Section>

      <Section title="Expiry and stock">
        <Stepper
          label="Warning period"
          value={settings.warningDays}
          min={1}
          max={60}
          suffix="days before expiry counts as 'expiring soon'"
          onChange={(n) => void app.updateSettings({ warningDays: n })}
        />
        <Stepper
          label="Low-stock level"
          value={settings.lowStockThreshold}
          min={0}
          max={100}
          suffix="or fewer (default for products with a quantity)"
          onChange={(n) => void app.updateSettings({ lowStockThreshold: n })}
        />
      </Section>

      <Section title="Appearance">
        <View style={styles.chips}>
          {(['system', 'light', 'dark'] as ThemePreference[]).map((t) => (
            <Chip
              key={t}
              label={t === 'system' ? 'Match phone' : t === 'light' ? 'Light' : 'Dark'}
              selected={settings.theme === t}
              onPress={() => void app.updateSettings({ theme: t })}
            />
          ))}
        </View>
      </Section>

      <Section title="Your data">
        <AppText muted>
          Everything is stored only on this phone. There is no account and no automatic sync between
          devices. Export a backup to keep your data safe or move it to another phone.
        </AppText>
        <Button
          title="Export backup (JSON)"
          icon="download-outline"
          variant="secondary"
          onPress={() => void exportData(app, 'json')}
        />
        <Button
          title="Export spreadsheet (CSV)"
          icon="grid-outline"
          variant="secondary"
          onPress={() => void exportData(app, 'csv')}
        />
        <Button
          title="Import backup (JSON)"
          icon="push-outline"
          variant="secondary"
          onPress={() => void importData(app)}
        />
        <AppText variant="caption" muted>
          Importing only adds products. You will be asked before anything on this phone is replaced,
          and nothing is ever deleted.
        </AppText>
      </Section>

      <Section title="About">
        <AppText>ExpiryMate {Constants.expoConfig?.version ?? ''}</AppText>
        <AppText variant="caption" muted>
          Expiry dates are entered by you. ExpiryMate is a reminder aid and cannot tell you whether
          a product is safe to use. When in doubt, follow the packaging and throw it away.
        </AppText>
        {__DEV__ ? (
          <Button
            title="Developer: load sample data"
            variant="ghost"
            onPress={() =>
              void app.importProducts(
                sampleProducts(localDateOf(app.services.now()), app.services.now()),
                false,
              )
            }
          />
        ) : null}
      </Section>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  section: { gap: spacing.sm },
  card: { gap: spacing.md },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stepBtn: { minWidth: 48, paddingHorizontal: 0 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
