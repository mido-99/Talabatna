import { requireMember } from './_auth';
import { errorResponse } from './_http';
import { revokeMember } from './_membership';

export async function DELETE(request: Request): Promise<Response> {
  try {
    const session = await requireMember(request);

    await revokeMember(session.family.id, session.member.id);

    return new Response(null, { status: 204 });
  } catch (error) {
    return errorResponse(error);
  }
}
