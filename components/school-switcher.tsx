'use client';

import { Building2, Search } from 'lucide-react';
import {
  Combobox,
  ComboboxTrigger,
  ComboboxContent,
  ComboboxInput,
  ComboboxList,
  ComboboxItem,
  ComboboxEmpty,
} from '@/components/ui/combobox';
import {
  matchesSchool,
  schools,
  type School,
  type SchoolId,
} from '@/lib/schools';

export function SchoolSwitcher({
  school,
  onChange,
  disabled,
}: {
  school: School;
  onChange: (school: SchoolId) => void;
  disabled?: boolean;
}) {
  return (
    <Combobox
      items={schools}
      value={school}
      itemToStringLabel={(item) => item.name}
      itemToStringValue={(item) => item.id}
      filter={matchesSchool}
      onValueChange={(item) => {
        if (item) onChange(item.id);
      }}
      autoHighlight
      disabled={disabled}
    >
      <ComboboxTrigger
        className="school-switcher"
        aria-label={`학교 검색 및 변경, 현재 ${school.name}`}
      >
        <Building2 size={17} aria-hidden="true" />
        <span>{school.name}</span>
      </ComboboxTrigger>
      <ComboboxContent className="school-menu">
        <div className="school-menu-heading">
          <Search size={17} aria-hidden="true" />
          <strong>학교 검색</strong>
        </div>
        <ComboboxInput
          className="school-search-input"
          placeholder="학교명 또는 약칭으로 검색"
          aria-label="학교명 또는 약칭"
          showTrigger={false}
        />
        <ComboboxEmpty className="school-search-empty">
          검색 결과가 없어요. 현재 경북대와 부산대를 지원합니다.
        </ComboboxEmpty>
        <ComboboxList>
          {(item: School) => (
            <ComboboxItem key={item.id} value={item} className="school-option">
              <div>
                <strong>{item.name}</strong>
                <span>{item.description}</span>
              </div>
            </ComboboxItem>
          )}
        </ComboboxList>
        <p className="school-menu-note">
          학교를 선택하면 공지와 예상 일정이 함께 바뀌어요.
        </p>
      </ComboboxContent>
    </Combobox>
  );
}
