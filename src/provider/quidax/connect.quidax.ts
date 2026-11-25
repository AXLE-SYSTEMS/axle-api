import {
  ENVIRONMENT,
  ErrorLevelEnum,
  HttpMethod,
  parseError,
  reportAppError,
  type IApiResponse,
} from "@/common";
import axios, { type AxiosRequestConfig } from "axios";

export const quidaxApi = axios.create({
  baseURL: ENVIRONMENT.QUIDAX.URL,
  timeout: 60000,
  headers: {
    "Content-Type": "application/json",
    Authorization: `Bearer ${ENVIRONMENT.QUIDAX.API_KEY}`,
  },
});

export const callQuidax = async <T>(
  url: string,
  method: HttpMethod,
  options?: { data?: any; params?: Record<string, any> }
): Promise<IApiResponse<T>> => {
  try {
    const config: AxiosRequestConfig = {
      url,
      method,
      ...(method === HttpMethod.GET
        ? { params: options?.params }
        : { ...options }),
    };

    const response = await quidaxApi.request(config);

    if (response.data.status !== "success") {
      reportAppError(response, "Quidax API Error", ErrorLevelEnum.PROVIDER, {
        url: `${ENVIRONMENT.QUIDAX.URL}${url}`,
        method,
        ...options,
      });
      return { error: response.data };
    }

    return { data: response.data, error: null };
  } catch (error: any) {
    reportAppError(error, "Quidax API Error", ErrorLevelEnum.PROVIDER, {
      url: `${ENVIRONMENT.QUIDAX.URL}${url}`,
      method,
      ...options,
    });
    return { error: parseError(error) };
  }
};
