import { createActionHeaders, type ActionsJson } from "@solana/actions";

const headers = createActionHeaders();

export const GET = async () => {
  const payload: ActionsJson = {
    rules: [
      {
        pathPattern: "/api/actions/**",
        apiPath: "/api/actions/**",
      },
    ],
  };
  return Response.json(payload, { headers });
};

export const OPTIONS = async () => {
  return new Response(null, { status: 204, headers });
};
