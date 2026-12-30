import {
  HttpError,
  withLifecycleCallbacks,
  type DataProvider,
  type GetListParams,
  type Identifier,
  type ResourceCallbacks,
} from "ra-core";
import type {
  Contact,
  ContactNote,
  Deal,
  DealNote,
  RAFile,
  Sale,
  SalesFormData,
  SearchResourceName,
  SearchResult,
  SignUpData,
} from "../../types";
import type { ConfigurationContextValue } from "../../root/ConfigurationContext";
import { getCompanyAvatar } from "../commons/getCompanyAvatar";
import { getContactAvatar } from "../commons/getContactAvatar";
import { searchDealCategories } from "../commons/searchDealCategories";
import {
  getIsInitialized,
  markInitializedCache,
  markTabAuthenticated,
} from "./authProvider";
import { neonQueuedFetch } from "./requestQueue";

async function apiFetch<T = any>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const headers: Record<string, string> = isFormData
    ? {}
    : { "Content-Type": "application/json" };

  const res = await neonQueuedFetch(url, {
    credentials: "include",
    ...options,
    headers: {
      ...headers,
      ...(options.headers as Record<string, string> | undefined),
    },
  });

  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const err = new HttpError(
      body?.message || res.statusText || "Request failed",
      res.status,
      body,
    );
    Object.assign(err, { code: body?.code, email: body?.email });
    throw err;
  }

  return (await res.json()) as T;
}

const getBaseDataProvider = (): DataProvider => ({
  async getList(resource, params) {
    return apiFetch(`/api/data/${encodeURIComponent(resource)}/list`, {
      method: "POST",
      body: JSON.stringify({
        filter: params.filter,
        pagination: params.pagination,
        sort: params.sort,
      }),
    });
  },

  async getOne(resource, params) {
    return apiFetch(
      `/api/data/${encodeURIComponent(resource)}/${encodeURIComponent(String(params.id))}`,
      { method: "GET" },
    );
  },

  async getMany(resource, params) {
    return apiFetch(`/api/data/${encodeURIComponent(resource)}/many`, {
      method: "POST",
      body: JSON.stringify({ ids: params.ids }),
    });
  },

  async getManyReference(resource, params) {
    return apiFetch(`/api/data/${encodeURIComponent(resource)}/list`, {
      method: "POST",
      body: JSON.stringify({
        filter: {
          ...params.filter,
          [params.target]: params.id,
        },
        pagination: params.pagination,
        sort: params.sort,
      }),
    });
  },

  async create(resource, params) {
    return apiFetch(`/api/data/${encodeURIComponent(resource)}`, {
      method: "POST",
      body: JSON.stringify({ data: params.data }),
    });
  },

  async update(resource, params) {
    return apiFetch(
      `/api/data/${encodeURIComponent(resource)}/${encodeURIComponent(String(params.id))}`,
      {
        method: "PATCH",
        body: JSON.stringify({ data: params.data }),
      },
    );
  },

  async updateMany(resource, params) {
    return apiFetch(`/api/data/${encodeURIComponent(resource)}`, {
      method: "PATCH",
      body: JSON.stringify({ ids: params.ids, data: params.data }),
    });
  },

  async delete(resource, params) {
    return apiFetch(
      `/api/data/${encodeURIComponent(resource)}/${encodeURIComponent(String(params.id))}`,
      { method: "DELETE" },
    );
  },

  async deleteMany(resource, params) {
    return apiFetch(`/api/data/${encodeURIComponent(resource)}`, {
      method: "DELETE",
      body: JSON.stringify({ ids: params.ids }),
    });
  },
});

const uploadFile = async (fi: Partial<RAFile>): Promise<RAFile> => {
  if (!fi) return fi as RAFile;
  if (
    fi.src &&
    !fi.src.startsWith("blob:") &&
    !fi.src.startsWith("data:") &&
    !(fi.rawFile instanceof File)
  ) {
    return fi as RAFile;
  }

  let fileToUpload: File | null =
    fi.rawFile instanceof File ? fi.rawFile : null;

  if (!fileToUpload && fi.src) {
    const blob = await fetch(fi.src)
      .then((res) => (res.ok ? res.blob() : null))
      .catch(() => null);
    if (!blob) return fi as RAFile;
    fileToUpload = new File([blob], fi.title || "attachment", {
      type: blob.type || fi.type || "application/octet-stream",
    });
  }

  if (!fileToUpload) return fi as RAFile;

  const formData = new FormData();
  formData.append("file", fileToUpload);

  const uploaded = await apiFetch<{
    path: string;
    src: string;
    type: string;
    title: string;
  }>("/api/upload", {
    method: "POST",
    body: formData,
  });

  fi.path = uploaded.path;
  fi.src = uploaded.src;
  fi.type = uploaded.type;
  return {
    src: uploaded.src,
    title: fi.title || uploaded.title,
    path: uploaded.path,
    type: uploaded.type,
  } as RAFile;
};

const processCompanyLogo = async (params: any) => {
  let logo = params.data.logo;

  if (logo?.rawFile instanceof File) {
    logo = await uploadFile(logo);
  } else if (!logo?.src && params.data.website) {
    try {
      const autoLogo = await getCompanyAvatar(params.data);
      if (autoLogo) {
        logo = autoLogo;
      }
    } catch {
      // Ignore favicon lookup failures
    }
  }

  return {
    ...params,
    data: {
      ...params.data,
      logo,
    },
  };
};

const processContactAvatar = async (params: any) => {
  const data = params.data as Partial<Contact>;
  if (data.avatar?.rawFile instanceof File) {
    const uploaded = await uploadFile(data.avatar);
    return { ...params, data: { ...data, avatar: uploaded } };
  }
  if (!data.avatar?.src && data.email_jsonb && data.email_jsonb.length > 0) {
    try {
      const avatarUrl = await getContactAvatar(data);
      if (avatarUrl) {
        return {
          ...params,
          data: { ...data, avatar: { src: avatarUrl } },
        };
      }
    } catch {
      // Ignore Gravatar/favicon lookup failures
    }
  }
  return params;
};

const getDataProviderWithCustomMethods = () => {
  const baseDataProvider = getBaseDataProvider();

  return {
    ...baseDataProvider,
    async getList(resource: string, params: GetListParams) {
      if (resource === "companies") {
        return baseDataProvider.getList("companies_summary", params);
      }
      if (resource === "contacts") {
        return baseDataProvider.getList("contacts_summary", params);
      }
      if (resource === "activity_log") {
        const { data, total } = await baseDataProvider.getList(
          "activity_log",
          params,
        );
        return {
          data: data.map((row: any) => ({
            ...row,
            contactNote: row.contact_note ?? undefined,
            dealNote: row.deal_note ?? undefined,
            contact_note: undefined,
            deal_note: undefined,
          })),
          total,
        };
      }
      return baseDataProvider.getList(resource, params);
    },

    async getOne(resource: string, params: any) {
      if (resource === "companies") {
        return baseDataProvider.getOne("companies_summary", params);
      }
      if (resource === "contacts") {
        return baseDataProvider.getOne("contacts_summary", params);
      }
      return baseDataProvider.getOne(resource, params);
    },

    async signUp({ email, password, first_name, last_name }: SignUpData) {
      const result = await apiFetch<{ id: string; email: string }>(
        "/api/auth/signup",
        {
          method: "POST",
          body: JSON.stringify({ email, password, first_name, last_name }),
        },
      );
      markInitializedCache();
      markTabAuthenticated();
      return {
        id: result.id,
        email,
        password,
      };
    },

    async salesCreate(body: SalesFormData): Promise<Sale> {
      const res = await apiFetch<{ data: Sale }>("/api/users", {
        method: "POST",
        body: JSON.stringify(body),
      });
      return res.data;
    },

    async salesUpdate(
      id: Identifier,
      data: Partial<Omit<SalesFormData, "password">>,
    ): Promise<Sale> {
      const res = await apiFetch<{ data: Sale }>("/api/users", {
        method: "PATCH",
        body: JSON.stringify({
          sales_id: id,
          email: data.email,
          secondary_emails: data.secondary_emails,
          first_name: data.first_name,
          last_name: data.last_name,
          administrator: data.administrator,
          disabled: data.disabled,
          avatar: data.avatar,
        }),
      });
      return res.data;
    },

    async updatePassword(id: Identifier): Promise<boolean> {
      const res = await apiFetch<{ data: boolean }>("/api/users/password", {
        method: "PATCH",
        body: JSON.stringify({ sales_id: id }),
      });
      return Boolean(res.data);
    },

    async unarchiveDeal(deal: Deal) {
      const { data: deals } = await baseDataProvider.getList<Deal>("deals", {
        filter: { stage: deal.stage },
        pagination: { page: 1, perPage: 1000 },
        sort: { field: "index", order: "ASC" },
      });

      const updatedDeals = deals.map((d, index) => ({
        ...d,
        index: d.id === deal.id ? 0 : index + 1,
        archived_at: d.id === deal.id ? null : d.archived_at,
      }));

      return await Promise.all(
        updatedDeals.map((updatedDeal) =>
          baseDataProvider.update("deals", {
            id: updatedDeal.id,
            data: updatedDeal,
            previousData: deals.find((d) => d.id === updatedDeal.id),
          }),
        ),
      );
    },

    async isInitialized() {
      return getIsInitialized();
    },

    async globalSearch(
      query: string,
      resources: readonly SearchResourceName[],
      maxResults: number,
    ): Promise<SearchResult[]> {
      const res = await apiFetch<{ data: SearchResult[] }>(
        "/api/rpc/global-search",
        {
          method: "POST",
          body: JSON.stringify({
            query,
            resources,
            max_results: maxResults,
          }),
        },
      );
      return res.data ?? [];
    },

    async mergeContacts(
      sourceId: Identifier,
      targetId: Identifier,
    ): Promise<any> {
      const res = await apiFetch<{ data: number }>("/api/rpc/merge-contacts", {
        method: "POST",
        body: JSON.stringify({ loserId: sourceId, winnerId: targetId }),
      });
      return res.data;
    },

    async getConfiguration(): Promise<ConfigurationContextValue> {
      const { data } = await baseDataProvider.getOne("configuration", {
        id: 1,
      });
      return (data?.config as ConfigurationContextValue) ?? {};
    },

    async updateConfiguration(
      config: ConfigurationContextValue,
    ): Promise<ConfigurationContextValue> {
      const processedConfig: ConfigurationContextValue = {
        ...config,
        lightModeLogo: await processConfigLogo(config.lightModeLogo),
        darkModeLogo: await processConfigLogo(config.darkModeLogo),
      };
      const { data } = await baseDataProvider.update("configuration", {
        id: 1,
        data: { config: processedConfig },
        previousData: { id: 1 },
      });
      return data.config as ConfigurationContextValue;
    },
  } satisfies DataProvider;
};

export type CrmDataProvider = ReturnType<
  typeof getDataProviderWithCustomMethods
>;

const processConfigLogo = async (logo: any): Promise<string> => {
  if (typeof logo === "string") return logo;
  if (logo?.rawFile instanceof File) {
    const uploaded = await uploadFile(logo);
    return uploaded.src;
  }
  return logo?.src ?? "";
};

const applyFullTextSearch = (columns: string[]) => (params: GetListParams) => {
  if (!params.filter?.q) {
    return params;
  }
  const { q, ...filter } = params.filter;
  return {
    ...params,
    filter: {
      ...filter,
      "@or": columns.reduce((acc, column) => {
        if (column === "email") {
          return { ...acc, ["email_fts@ilike"]: q };
        }
        if (column === "phone") {
          return { ...acc, ["phone_fts@ilike"]: q };
        }
        return { ...acc, [`${column}@ilike`]: q };
      }, {}),
    },
  };
};

const lifeCycleCallbacks: ResourceCallbacks[] = [
  {
    resource: "configuration",
    beforeUpdate: async (params) => {
      const cfg = params.data.config;
      if (cfg) {
        return {
          ...params,
          data: {
            ...params.data,
            config: {
              ...cfg,
              lightModeLogo: await processConfigLogo(cfg.lightModeLogo),
              darkModeLogo: await processConfigLogo(cfg.darkModeLogo),
            },
          },
        };
      }
      return params;
    },
  },
  {
    resource: "contact_notes",
    beforeSave: async (data: ContactNote) => {
      if (data.attachments) {
        data.attachments = await Promise.all(
          data.attachments.map((fi) => uploadFile(fi)),
        );
      }
      return data;
    },
  },
  {
    resource: "deal_notes",
    beforeSave: async (data: DealNote) => {
      if (data.attachments) {
        data.attachments = await Promise.all(
          data.attachments.map((fi) => uploadFile(fi)),
        );
      }
      return data;
    },
  },
  {
    resource: "sales",
    beforeGetList: async (params) =>
      applyFullTextSearch(["first_name", "last_name"])(params),
    beforeSave: async (data: Sale) => {
      if (data.avatar) {
        data.avatar = await uploadFile(data.avatar);
      }
      return data;
    },
  },
  {
    resource: "contacts",
    beforeGetList: async (params) =>
      applyFullTextSearch([
        "first_name",
        "last_name",
        "company_name",
        "title",
        "email",
        "phone",
        "background",
      ])(params),
    beforeCreate: async (params) => processContactAvatar(params),
    beforeUpdate: async (params) => processContactAvatar(params),
  },
  {
    resource: "companies",
    beforeGetList: async (params) =>
      applyFullTextSearch([
        "name",
        "phone_number",
        "website",
        "zipcode",
        "city",
        "state_abbr",
      ])(params),
    beforeCreate: async (params) => {
      const createParams = await processCompanyLogo(params);
      return {
        ...createParams,
        data: {
          created_at: new Date().toISOString(),
          ...createParams.data,
        },
      };
    },
    beforeUpdate: async (params) => processCompanyLogo(params),
  },
  {
    resource: "contacts_summary",
    beforeGetList: async (params) =>
      applyFullTextSearch(["first_name", "last_name"])(params),
  },
  {
    resource: "deals",
    beforeGetList: async (params, dataProvider) =>
      searchDealCategories(
        applyFullTextSearch(["name", "description"])(params),
        params.filter?.q,
        dataProvider,
      ),
  },
];

export const getDataProvider = (): CrmDataProvider => {
  return withLifecycleCallbacks(
    getDataProviderWithCustomMethods(),
    lifeCycleCallbacks,
  ) as CrmDataProvider;
};
