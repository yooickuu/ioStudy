import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CalendarDays, Download, FileUp, RefreshCw, Share } from 'lucide-react'
import { exportSchedule } from '../shared/model'
import { findGroupTemplate } from '../shared/templates'
import { Sheet, Row, download, useHub } from './core'
import { Template } from './profile'
import { Import, scheduleLabel, importLabel } from './schedule'

export function ScheduleOptions({
  close,
  showManage = true,
}: {
  close: () => void
  showManage?: boolean
}) {
  const { s, t } = useHub()
  const nav = useNavigate()
  const [panel, set] = useState('')
  const groupTemplate = s.profile ? findGroupTemplate(s.profile.group) : undefined

  if (panel === 'seed' && groupTemplate) {
    return (
      <Sheet title={groupTemplate.group} close={() => set('')}>
        <Template
          group={s.profile!.group}
          done={() => {
            set('')
            close()
          }}
        />
      </Sheet>
    )
  }
  if (panel === 'import') {
    return <Import close={() => set('')} done={close} />
  }
  return (
    <Sheet title={t(scheduleLabel)} close={close}>
      <div className="group">
        {showManage && (
          <Row
            icon={CalendarDays}
            label={t('Управление|Manage|Басқару')}
            action={() => nav('/schedule')}
          />
        )}
        <Row icon={FileUp} label={t(importLabel)} action={() => set('import')} />
        {[false, true].map((share) => (
          <Row
            key={String(share)}
            icon={share ? Share : Download}
            label={t(
              share
                ? 'Поделиться расписанием|Share schedule|Кестемен бөлісу'
                : 'Экспорт JSON|Export JSON|JSON экспорттау',
            )}
            action={() => download('schedule.json', exportSchedule(s.lessons), share)}
          />
        ))}
        {groupTemplate && (
          <Row
            icon={RefreshCw}
            label={t(
              'Загрузить расписание группы|Load group schedule|Топ кестесін жүктеу',
            )}
            detail={groupTemplate.group}
            action={() => set('seed')}
          />
        )}
      </div>
    </Sheet>
  )
}
