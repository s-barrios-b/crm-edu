import { config } from "../root/config";

export const disableEmailPasswordAuthentication =
  config.disableEmailPasswordAuthentication === true;

export const googleWorkplaceDomain: string | undefined =
  config.googleWorkplaceDomain;

export const microsoftSsoEnabled = config.microsoftSsoEnabled === true;

export const allowedEmailDomain: string | undefined = config.allowedEmailDomain;
