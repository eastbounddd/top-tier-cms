"use client";

import { useActionState } from "react";

type LinkState = { message: string; error?: boolean };

export function WriterAccountLinkForm({ accounts, writers, link }: {
  accounts: { id: string; display_name: string; role: string }[];
  writers: { id: string; name: string; slug: string }[];
  link: (state: LinkState, data: FormData) => Promise<LinkState>;
}) {
  const [state, submit, pending] = useActionState(link, { message: "" });

  return <form className="panel writer-form" action={submit}>
    <h2>Link a login to a writer profile</h2>
    <label>Login
      <select name="account_id" required defaultValue="" disabled={pending}>
        <option value="">Choose a login</option>
        {accounts.map(account => <option key={account.id} value={account.id}>
          {account.display_name || account.id} ({account.role})
        </option>)}
      </select>
    </label>
    <label>Public writer profile
      <select name="writer_profile_id" required defaultValue="" disabled={pending}>
        <option value="">Choose a writer profile</option>
        {writers.map(writer => <option key={writer.id} value={writer.id}>{writer.name} ({writer.slug})</option>)}
      </select>
    </label>
    <button className="red-button" disabled={pending}>{pending ? "Linking…" : "Save link"}</button>
    {state.message && <p className={state.error ? "error" : undefined} role={state.error ? "alert" : "status"}>{state.message}</p>}
  </form>;
}
