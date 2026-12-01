import {
  dependencies,
  hasDependencies,
  hasPreviewTexture,
  PackageMeta,
} from "@/util/package-meta";
import { useEffect, useState } from "react";
import { NextPageContext } from "next";
import Link from "next/link";
import { useRouter } from "next/router";
import clipboardCopy from "clipboard-copy";
import { useAppContext } from "@/components/context";
import ModPreview from "@/components/mod-preview";
import PageActions from "@/components/page-actions";
import { PublicAccountData } from "@/util/public-account-data";
import classNames from "classnames";
import styles from "@/styles/Mod.module.css";
import { requestJSON } from "@/util/request";
import Head from "next/head";

type Props = {
  meta?: PackageMeta;
  uploader?: PublicAccountData;
  canEdit?: boolean;
};

function snakeToTitle(text: string) {
  return text
    .split("_")
    .map((s) => s[0].toUpperCase() + s.slice(1))
    .join(" ");
}

function ExactNameLink({ name, category }: { name: string; category: string }) {
  return (
    <Link
      href={`/mods?exact_name=${encodeURIComponent(name)}&category=${category}`}
    >
      "{name}"
    </Link>
  );
}

function RecipeList({ meta }: { meta: PackageMeta }) {
  type IdToNameMap = { [id: string]: string };
  const [idToNameMap, setIdToNameMap] = useState<IdToNameMap>({});

  useEffect(() => {
    const map: IdToNameMap = {};

    if (!meta || !meta.package.recipes) {
      return;
    }

    const requestedIds: { [key: string]: boolean } = {};

    let valid = true;
    const requestId = (id: string) => {
      if (requestedIds[id]) {
        return;
      }

      requestedIds[id] = true;

      const encodedId = encodeURIComponent(id);

      requestJSON(`/api/mods/${encodedId}/meta`).then((result) => {
        if (result.ok && valid) {
          const otherMeta = result.value as PackageMeta;
          map[id] = otherMeta.package.name;
          setIdToNameMap({ ...map });
        }
      });
    };

    for (const recipe of meta.package.recipes) {
      if ("id" in recipe) {
        requestId(recipe.id);
      } else if ("mix" in recipe) {
        for (const card of recipe.mix) {
          if ("id" in card) {
            requestId(card.id);
          }
        }
      }
    }

    return () => {
      valid = false;
    };
  }, [meta]);

  const idToNameComponent = (id: string) => {
    return <Link href={`/mods/${id}`}>{idToNameMap[id] ?? id}</Link>;
  };

  return (
    <div>
      Recipes:
      {meta.package.recipes?.map((recipe, i) => {
        if ("id" in recipe) {
          return (
            <div key={i}>
              {idToNameComponent(recipe.id)}
              {": "}
              {recipe.codes.join(" -> ")}
            </div>
          );
        } else if ("name" in recipe) {
          return (
            <div key={i}>
              <ExactNameLink name={recipe.name} category="card" />
              {recipe.codes.join(" -> ")}
            </div>
          );
        } else if ("mix" in recipe) {
          return (
            <div key={i}>
              {recipe.mix.map((card, i) => {
                return (
                  <span key={i}>
                    {i > 0 && ((recipe.ordered ?? true) ? " -> " : " + ")}
                    {"id" in card ? (
                      idToNameComponent(card.id)
                    ) : (
                      <ExactNameLink name={card.name} category="card" />
                    )}
                  </span>
                );
              })}
            </div>
          );
        } else {
          return <div key={i}>{"? -> ? -> ?"}</div>;
        }
      })}
    </div>
  );
}

function MetaField({
  label,
  content,
}: {
  label: string;
  content: React.ReactNode | React.ReactNode[];
}) {
  return (
    <div>
      {label}:
      <ul>
        {Array.isArray(content) ? (
          content.map((row, i) => <li key={i}>{row}</li>)
        ) : (
          <li>{content}</li>
        )}
      </ul>
    </div>
  );
}

function PatchAction({
  children,
  encodedId,
  patch,
  onSuccess,
  asAdmin,
}: {
  encodedId: string;
  patch: Partial<PackageMeta>;
  onSuccess: () => void;
  asAdmin: boolean;
} & React.PropsWithChildren) {
  const [toggling, setTogglingHidden] = useState(false);

  return (
    <a
      className={classNames({
        ["disabled_link"]: toggling,
        ["admin-link"]: asAdmin,
      })}
      onClick={async () => {
        setTogglingHidden(true);

        try {
          const response = await fetch(`/api/mods/${encodedId}/meta`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(patch),
          });

          if (response.ok) {
            onSuccess();
          }
        } finally {
          setTogglingHidden(false);
        }
      }}
    >
      {children}
    </a>
  );
}

export default function ModPage({ meta, uploader, canEdit }: Props) {
  const [hashText, setHashText] = useState("COPY HASH");
  const [hidden, setHidden] = useState(meta?.hidden);
  const [containsGeneratedCode, setContainsGeneratedCode] = useState(
    meta?.contains_ai_generated_code,
  );
  const [deleting, setDeleting] = useState(false);
  const [updatedDate, setUpdatedDate] = useState<string | undefined>(undefined);
  const [uploadDate, setUploadDate] = useState<string | undefined>(undefined);
  const context = useAppContext();
  const router = useRouter();

  // locale can only be handled on the client, as the server doesn't have this information
  useEffect(() => {
    setUpdatedDate(
      meta?.updated_date
        ? new Date(meta.updated_date).toLocaleString()
        : undefined,
    );

    setUploadDate(
      meta?.creation_date
        ? new Date(meta.creation_date).toLocaleString()
        : undefined,
    );
  }, [meta]);

  if (!meta) {
    return <>Package not found.</>;
  }

  const encodedId = encodeURIComponent(meta.package.id);
  const categoryTitle = snakeToTitle(meta.package.category);
  const description = meta.package.long_description || meta.package.description;
  const name = meta.package.long_name || meta.package.name;

  const isAdmin = context.account?.admin ?? false;
  const isModerator = isAdmin || (context.account?.moderator ?? false);

  return (
    <>
      <Head>
        <title>{`${name} - ${categoryTitle} Package - Hub OS`}</title>
        <meta
          key="description"
          name="description"
          content={meta.package.long_description ?? meta.package.description}
        />
        {/* Open Graph image */}
        {hasPreviewTexture(meta) && (
          <meta
            property="og:image"
            content={`/api/mods/${encodedId}/preview`}
          />
        )}
      </Head>

      <div className={styles.top_controls}>
        <Link href={context.modQuery ? `/mods?${context.modQuery}` : "/mods"}>
          {"< MODS"}
        </Link>

        <div className={styles.owner_controls}>
          {(canEdit || isModerator) && (
            <PatchAction
              asAdmin={isModerator}
              encodedId={encodedId}
              patch={{ hidden: !hidden }}
              onSuccess={() => setHidden(!hidden)}
            >
              {hidden ? "PUBLISH" : "UNLIST"}
            </PatchAction>
          )}

          {(canEdit || isModerator) && (
            <PatchAction
              asAdmin={isModerator}
              encodedId={encodedId}
              patch={{ contains_ai_generated_code: !containsGeneratedCode }}
              onSuccess={() => setContainsGeneratedCode(!containsGeneratedCode)}
            >
              {containsGeneratedCode ? "REMOVE AI" : "DISCLOSE AI"}
            </PatchAction>
          )}

          {(canEdit || isAdmin) && (
            <a
              className={classNames({
                ["disabled_link"]: deleting,
                ["admin-link"]: isAdmin,
              })}
              onClick={async () => {
                if (!confirm(`Delete ${name}?`)) {
                  return;
                }

                setDeleting(true);

                try {
                  await fetch(`/api/mods/${encodedId}`, { method: "DELETE" });
                  router.push(`/mods`);
                } catch {
                  setDeleting(false);
                }
              }}
            >
              DELETE
            </a>
          )}
        </div>
      </div>

      <div className={styles.dynamic_container}>
        <ModPreview meta={meta} className={styles.preview} />

        <div className={styles.meta}>
          <div>
            {name} - {categoryTitle} Package
          </div>

          {description && <div>{description}</div>}

          {meta.package.recipes && <RecipeList meta={meta} />}

          {containsGeneratedCode && (
            <>
              <div>--- AI Generated Content Disclosure ---</div>

              <div>This mod contains AI generated code.</div>
            </>
          )}
        </div>
      </div>

      <div className={styles.meta}>
        {uploader && (
          <MetaField
            label="Uploader"
            content={
              <a href={`/profile/${encodeURIComponent(uploader.id as string)}`}>
                {uploader.username}
              </a>
            }
          />
        )}

        {uploadDate != undefined && (
          <MetaField label="Upload Date" content={uploadDate} />
        )}

        {updatedDate != undefined && (
          <MetaField label="Last Update" content={updatedDate} />
        )}

        <MetaField label="Package ID" content={meta.package.id} />

        {meta.defines?.characters?.length! > 0 && (
          <MetaField
            label="Defines"
            content={meta.defines!.characters!.map(({ id }) => id)}
          />
        )}

        {hasDependencies(meta) && (
          <MetaField
            label="Defines"
            content={dependencies(meta).map((id) => (
              <Link href={`/mods/${encodeURIComponent(id)}`}>{id}</Link>
            ))}
          />
        )}
      </div>

      <PageActions>
        {meta.hash && (
          <a
            title={meta.hash}
            onClick={() => {
              clipboardCopy(meta.hash!).then(() => {
                setHashText("COPIED!");
              });
            }}
          >
            {hashText}
          </a>
        )}
        <a href={`/api/mods/${encodedId}`} download={`${meta.package.id}.zip`}>
          DOWNLOAD
        </a>
      </PageActions>
    </>
  );
}

export async function getServerSideProps(context: NextPageContext) {
  const props: Props = {};

  const encodedId = encodeURIComponent(context.query.id as string);

  async function requestMeta() {
    const uri = `${process.env.NEXT_PUBLIC_HOST!}/api/mods/${encodedId}/meta`;

    const metaResult = await requestJSON(uri);

    if (metaResult.ok) {
      props.meta = metaResult.value;
    }
  }

  async function requestUploader() {
    if (props.meta) {
      const uploaderId = props.meta.creator;
      const uri = `${process.env.NEXT_PUBLIC_HOST!}/api/users/${uploaderId}`;

      const uploaderResult = await requestJSON(uri);

      if (uploaderResult.ok) {
        props.uploader = uploaderResult.value;
      }
    }
  }

  async function requestEditPermission() {
    const cookie = context.req?.headers.cookie;

    if (cookie) {
      const uri = `${process.env
        .NEXT_PUBLIC_HOST!}/api/mods/${encodedId}/edit-permission`;

      const requestResult = await requestJSON(uri, {
        headers: { cookie },
      });

      if (requestResult.ok) {
        props.canEdit = requestResult.value;
      }
    }
  }

  const promises = [requestEditPermission()];

  // remaining promises require props.meta
  await requestMeta();

  promises.push(requestUploader());

  await Promise.all(promises);

  return {
    props,
  };
}
