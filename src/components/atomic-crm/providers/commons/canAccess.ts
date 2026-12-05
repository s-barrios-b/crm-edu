// FIXME: This should be exported from the ra-core package
type CanAccessParams<
  RecordType extends Record<string, any> = Record<string, any>,
> = {
  action: string;
  resource: string;
  record?: RecordType;
};

export const canAccess = <
  RecordType extends Record<string, any> = Record<string, any>,
>(
  role: string,
  params: CanAccessParams<RecordType>,
) => {
  if (role === "admin") {
    return true;
  }

  // Non admins can't access administrative resources
  if (
    params.resource === "sales" ||
    params.resource === "configuration" ||
    params.resource === "deletion_requests" ||
    params.resource === "custom_fields"
  ) {
    return false;
  }

  // Only administrators can delete records directly; gestores submit deletion requests
  if (params.action === "delete") {
    return false;
  }

  return true;
};
