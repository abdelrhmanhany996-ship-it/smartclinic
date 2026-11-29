'use client';
import { PageHeader } from '@/components/shell';
import { MessageSettings } from '@/components/message-settings';
import { usePrefs } from '@/components/providers';

export default function NurseSettings() { const { t } = usePrefs(); return <><PageHeader title={t('st.title')} /><MessageSettings /></>; }
