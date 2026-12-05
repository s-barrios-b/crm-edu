import { useDataProvider, useGetIdentity } from "ra-core";
import { useCallback, useMemo } from "react";

import type { Tag } from "../types";
import { createEachRow } from "../dataImport/createEachRow";
import { fetchRecordsWithCache } from "../dataImport/fetchRecordsWithCache";
import { useCompanyResolver } from "../dataImport/useCompanyResolver";

export type ContactImportSchema = {
  first_name: string;
  last_name: string;
  gender: string;
  title: string;
  company: string;
  email_work: string;
  email_home: string;
  email_other: string;
  phone_work: string;
  phone_home: string;
  phone_other: string;
  background: string;
  avatar: string;
  first_seen: string;
  last_seen: string;
  has_newsletter: string;
  status: string;
  tags: string;
  linkedin_url: string;
  [key: string]: string | undefined;
};

const KNOWN_BASE_CUSTOM_KEYS = new Set([
  "nivel_posgrado",
  "programa_posgrado",
  "modalidad",
  "cohorte",
  "canal_captacion",
]);

function extractCustomValuesFromCsvRow(
  row: Record<string, string | undefined>,
): Record<string, string> {
  const custom: Record<string, string> = {};
  for (const [rawKey, rawVal] of Object.entries(row)) {
    const val = rawVal?.trim();
    if (!val) continue;
    if (rawKey.startsWith("custom_")) {
      const key = rawKey.slice(7).trim();
      if (key) custom[key] = val;
    } else if (KNOWN_BASE_CUSTOM_KEYS.has(rawKey)) {
      custom[rawKey] = val;
    }
  }
  return custom;
}

export function useContactImport() {
  const today = new Date().toISOString();
  const user = useGetIdentity();
  const dataProvider = useDataProvider();

  const getCompanies = useCompanyResolver();

  // Tags cache to avoid creating the same tag multiple times and costly roundtrips
  // Cache is dependent of dataProvider, so it's safe to use it as a dependency
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tagsCache = useMemo(() => new Map<string, Tag>(), [dataProvider]);
  const getTags = useCallback(
    async (names: string[]) =>
      fetchRecordsWithCache<Tag>(
        "tags",
        tagsCache,
        names,
        (name) => ({
          name,
          color: "#f9f9f9",
        }),
        dataProvider,
      ),
    [tagsCache, dataProvider],
  );

  const processBatch = useCallback(
    async (batch: ContactImportSchema[]) => {
      const [companies, tags] = await Promise.all([
        getCompanies(
          batch
            .map((contact) => contact.company?.trim())
            .filter((name) => name),
        ),
        getTags(batch.flatMap((batch) => parseTags(batch.tags))),
      ]);

      return createEachRow(
        batch.map(
          ({
            first_name,
            last_name,
            gender,
            title,
            email_work,
            email_home,
            email_other,
            phone_work,
            phone_home,
            phone_other,
            background,
            first_seen,
            last_seen,
            has_newsletter,
            status,
            company: companyName,
            tags: tagNames,
            linkedin_url,
            ...restColumns
          }) => {
            const email_jsonb = [
              { email: email_work, type: "Work" },
              { email: email_home, type: "Home" },
              { email: email_other, type: "Other" },
            ].filter(({ email }) => email);
            const phone_jsonb = [
              { number: phone_work, type: "Work" },
              { number: phone_home, type: "Home" },
              { number: phone_other, type: "Other" },
            ].filter(({ number }) => number);
            const company = companyName?.trim()
              ? companies.get(companyName.trim())
              : undefined;
            const tagList = parseTags(tagNames)
              .map((name) => tags.get(name))
              .filter((tag): tag is Tag => !!tag);
            const custom_values = extractCustomValuesFromCsvRow(restColumns);

            const payload = {
              first_name,
              last_name,
              gender,
              title,
              email_jsonb,
              phone_jsonb,
              background,
              first_seen: first_seen
                ? new Date(first_seen).toISOString()
                : today,
              last_seen: last_seen ? new Date(last_seen).toISOString() : today,
              has_newsletter,
              status,
              company_id: company?.id,
              tags: tagList.map((tag) => tag.id),
              sales_id: user?.identity?.id,
              linkedin_url,
              ...(Object.keys(custom_values).length > 0
                ? { custom_values }
                : {}),
            };

            return dataProvider
              .create("contacts", { data: payload })
              .catch(async (err: any) => {
                const dup = err?.body?.duplicate as
                  | {
                      id?: number;
                      email_jsonb?: Array<{ email: string; type: string }>;
                      phone_jsonb?: Array<{ number: string; type: string }>;
                    }
                  | undefined;
                if (err?.status === 409 && dup?.id) {
                  const mergedEmails = [
                    ...(dup.email_jsonb ?? []),
                    ...email_jsonb,
                  ].filter(
                    (e, idx, arr) =>
                      arr.findIndex(
                        (x) => x.email.toLowerCase() === e.email.toLowerCase(),
                      ) === idx,
                  );
                  const mergedPhones = [
                    ...(dup.phone_jsonb ?? []),
                    ...phone_jsonb,
                  ].filter(
                    (p, idx, arr) =>
                      arr.findIndex(
                        (x) =>
                          x.number.replace(/\D+/g, "") ===
                          p.number.replace(/\D+/g, ""),
                      ) === idx,
                  );
                  return dataProvider.update("contacts", {
                    id: dup.id,
                    data: {
                      email_jsonb: mergedEmails,
                      phone_jsonb: mergedPhones,
                      ...(title ? { title } : {}),
                      ...(company?.id ? { company_id: company.id } : {}),
                      ...(background ? { background } : {}),
                    },
                    previousData: { id: dup.id },
                  });
                }
                throw err;
              });
          },
        ),
      );
    },
    [dataProvider, getCompanies, getTags, user?.identity?.id, today],
  );

  return processBatch;
}

const parseTags = (tags: string) =>
  tags
    ?.split(",")
    ?.map((tag: string) => tag.trim())
    ?.filter((tag: string) => tag) ?? [];
