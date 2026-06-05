type IconProps = {
  className?: string;
  size?: number;
};

function MediaIcon({
  children,
  className,
  size = 24,
  viewBox = "0 0 32 32",
}: IconProps & { children: React.ReactNode; viewBox?: string }) {
  return (
    <svg
      aria-hidden="true"
      className={className}
      width={size}
      height={size}
      viewBox={viewBox}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
    >
      {children}
    </svg>
  );
}

export function PlayIcon(props: IconProps) {
  return (
    <MediaIcon {...props}>
      <path
        d="M10.6667 6.6548C10.6667 6.10764 11.2894 5.79346 11.7295 6.11862L24.377 15.4634C24.7377 15.7298 24.7377 16.2692 24.3771 16.5357L11.7295 25.8813C11.2895 26.2065 10.6667 25.8923 10.6667 25.3451L10.6667 6.6548Z"
        fill="currentColor"
      />
    </MediaIcon>
  );
}

export function PauseIcon(props: IconProps) {
  return (
    <MediaIcon {...props}>
      <path
        d="M8.66667 6.66667C8.29848 6.66667 8 6.96514 8 7.33333V24.6667C8 25.0349 8.29848 25.3333 8.66667 25.3333H12.6667C13.0349 25.3333 13.3333 25.0349 13.3333 24.6667V7.33333C13.3333 6.96514 13.0349 6.66667 12.6667 6.66667H8.66667Z"
        fill="currentColor"
      />
      <path
        d="M19.3333 6.66667C18.9651 6.66667 18.6667 6.96514 18.6667 7.33333V24.6667C18.6667 25.0349 18.9651 25.3333 19.3333 25.3333H23.3333C23.7015 25.3333 24 25.0349 24 24.6667V7.33333C24 6.96514 23.7015 6.66667 23.3333 6.66667H19.3333Z"
        fill="currentColor"
      />
    </MediaIcon>
  );
}

export function RepeatIcon(props: IconProps) {
  return (
    <MediaIcon {...props}>
      <path
        d="M22.1969 4.98846C21.7569 4.66331 21.1341 4.97748 21.1341 5.52465V7.20266C21.1341 7.27629 21.0744 7.33599 21.0008 7.33599H11.1341C8.18859 7.33599 5.80078 9.72381 5.80078 12.6693V14.6693C5.80078 15.0375 6.09925 15.336 6.46744 15.336H8.20078C8.56897 15.336 8.86744 15.0375 8.86744 14.6693V13.0691C8.86744 11.5963 10.0613 10.4024 11.5341 10.4024H21.0008C21.0744 10.4024 21.1341 10.4621 21.1341 10.5357V12.215C21.1341 12.7621 21.7569 13.0763 22.197 12.7511L26.7242 9.40583C27.0849 9.13934 27.0849 8.59995 26.7242 8.33347L22.1969 4.98846Z"
        fill="currentColor"
      />
      <path
        d="M10.8652 24.7975C10.8652 24.7238 10.9249 24.6641 10.9986 24.6641H20.8652C23.8108 24.6641 26.1986 22.2763 26.1986 19.3308V17.3308C26.1986 16.9626 25.9001 16.6641 25.5319 16.6641H23.7986C23.4304 16.6641 23.1319 16.9626 23.1319 17.3308V18.931C23.1319 20.4038 21.938 21.5977 20.4652 21.5977H10.9986C10.9249 21.5977 10.8652 21.538 10.8652 21.4644V19.7851C10.8652 19.238 10.2425 18.9238 9.80239 19.249L5.27512 22.5943C4.91447 22.8608 4.91448 23.4002 5.27514 23.6666L9.80241 27.0116C10.2425 27.3368 10.8652 27.0226 10.8652 26.4755V24.7975Z"
        fill="currentColor"
      />
    </MediaIcon>
  );
}

export function ShuffleIcon(props: IconProps) {
  return (
    <MediaIcon {...props}>
      <path
        d="M23.7295 5.65252C23.2894 5.32737 22.6667 5.64155 22.6667 6.18871V7.86672C22.6667 7.94036 22.607 8.00005 22.5333 8.00005H21.3333C18.6228 8.00005 16.2268 9.34843 14.7798 11.411C14.7251 11.489 14.6083 11.489 14.5536 11.411C13.1065 9.34843 10.7106 8.00005 8.00001 8.00005H6.00001C5.63182 8.00005 5.33334 8.29853 5.33334 8.66672V10.3998C5.33334 10.768 5.63182 11.0665 6.00001 11.0665H8.00001C10.724 11.0665 12.9336 13.2748 12.9336 16.0001C12.9336 18.7253 10.724 20.9336 8.00001 20.9336H6.00001C5.63182 20.9336 5.33334 21.2321 5.33334 21.6003V23.3334C5.33334 23.7016 5.63182 24.0001 6.00001 24.0001H8.00001C10.7106 24.0001 13.1065 22.6517 14.5536 20.5891C14.6083 20.5111 14.7251 20.5111 14.7798 20.5891C16.2268 22.6517 18.6228 24.0001 21.3333 24.0001H22.5333C22.607 24.0001 22.6667 24.0597 22.6667 24.1334V25.8113C22.6667 26.3585 23.2895 26.6727 23.7295 26.3475L28.2568 23.0022C28.6175 22.7357 28.6174 22.1963 28.2568 21.9298L23.7295 18.5848C23.2894 18.2597 22.6667 18.5738 22.6667 19.121V20.8003C22.6667 20.874 22.607 20.9336 22.5333 20.9336H21.3333C18.6094 20.9336 16.3997 18.7253 16.3997 16.0001C16.3997 13.2748 18.6094 11.0665 21.3333 11.0665H22.5333C22.607 11.0665 22.6667 11.1262 22.6667 11.1998V12.879C22.6667 13.4262 23.2895 13.7404 23.7295 13.4152L28.2568 10.0699C28.6175 9.8034 28.6174 9.26401 28.2568 8.99753L23.7295 5.65252Z"
        fill="currentColor"
      />
    </MediaIcon>
  );
}

export function PreviousIcon(props: IconProps) {
  return (
    <MediaIcon {...props}>
      <path d="M7 7.3333C7 6.9651 7.2985 6.6666 7.6667 6.6666H9.3333C9.7015 6.6666 10 6.9651 10 7.3333V24.6666C10 25.0348 9.7015 25.3333 9.3333 25.3333H7.6667C7.2985 25.3333 7 25.0348 7 24.6666V7.3333Z" fill="currentColor" />
      <path d="M24.5214 7.0897C24.9582 6.762 25.5833 7.0736 25.5833 7.6195V24.3805C25.5833 24.9264 24.9582 25.238 24.5214 24.9103L13.3139 16.5298C12.9574 16.2633 12.9574 15.7367 13.3139 15.4702L24.5214 7.0897Z" fill="currentColor" />
    </MediaIcon>
  );
}

export function NextIcon(props: IconProps) {
  return (
    <MediaIcon {...props}>
      <path d="M25 7.3333C25 6.9651 24.7015 6.6666 24.3333 6.6666H22.6667C22.2985 6.6666 22 6.9651 22 7.3333V24.6666C22 25.0348 22.2985 25.3333 22.6667 25.3333H24.3333C24.7015 25.3333 25 25.0348 25 24.6666V7.3333Z" fill="currentColor" />
      <path d="M7.4786 7.0897C7.0418 6.762 6.4167 7.0736 6.4167 7.6195V24.3805C6.4167 24.9264 7.0418 25.238 7.4786 24.9103L18.6861 16.5298C19.0426 16.2633 19.0426 15.7367 18.6861 15.4702L7.4786 7.0897Z" fill="currentColor" />
    </MediaIcon>
  );
}

export function PlaylistAddIcon(props: IconProps) {
  return (
    <MediaIcon {...props} viewBox="0 0 24 24">
      <path d="M19 8h-14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 12h9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M11 16h-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M15 16h6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M18 13v6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </MediaIcon>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <MediaIcon {...props} viewBox="0 0 24 24">
      <path d="M12 5l0 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 12l14 0" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </MediaIcon>
  );
}

export function EditIcon(props: IconProps) {
  return (
    <MediaIcon {...props} viewBox="0 0 24 24">
      <path d="M7 7h-1a2 2 0 0 0 -2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2 -2v-1" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M20.385 6.585a2.1 2.1 0 0 0 -2.97 -2.97l-8.415 8.385v3h3l8.385 -8.415" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M16 5l3 3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </MediaIcon>
  );
}

export function TrashIcon(props: IconProps) {
  return (
    <MediaIcon {...props} viewBox="0 0 24 24">
      <path d="M4 7l16 0" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M10 11l0 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M14 11l0 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </MediaIcon>
  );
}
