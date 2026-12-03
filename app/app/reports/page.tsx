'use client';
import { PageHeader } from '@/components/shell';
import { ReportsView } from '@/components/reports-view';
import { AiAnalysis } from '@/components/ai-analysis';
import { usePrefs } from '@/components/providers';
export default function Reports() { const { t } = usePrefs(); return <><PageHeader title={t('rp.title')} /><AiAnalysis /><ReportsView /></>; }
