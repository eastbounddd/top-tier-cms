import Image, { type ImageProps } from "next/image";

type SchoolLogoImageProps = Pick<ImageProps, "alt" | "width" | "height" | "loading" | "unoptimized"> & {
  src: string;
  darkSrc?: string;
};

export function SchoolLogoImage({ src, darkSrc, alt, ...props }: SchoolLogoImageProps) {
  if (!darkSrc) return <Image {...props} src={src} alt={alt} />;

  return <>
    {alt && <span className="school-logo-label" role="img" aria-label={alt} />}
    <Image {...props} src={src} loading="eager" alt="" aria-hidden="true" className="school-logo-light" />
    <Image {...props} src={darkSrc} loading="eager" alt="" aria-hidden="true" className="school-logo-dark" unoptimized />
  </>;
}
