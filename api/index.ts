import { handleApiRequest } from "../server/router.js";

export function GET(req: Request): Promise<Response> {
  return handleApiRequest(req);
}

export function POST(req: Request): Promise<Response> {
  return handleApiRequest(req);
}

export function PUT(req: Request): Promise<Response> {
  return handleApiRequest(req);
}

export function PATCH(req: Request): Promise<Response> {
  return handleApiRequest(req);
}

export function DELETE(req: Request): Promise<Response> {
  return handleApiRequest(req);
}

export function OPTIONS(req: Request): Promise<Response> {
  return handleApiRequest(req);
}
