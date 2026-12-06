import App from "@/components/App";

export default async function ServerPage({ params }: PageProps<"/s/[slug]">) {
  const { slug } = await params;
  return <App slug={slug} />;
}
