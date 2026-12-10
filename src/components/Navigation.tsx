/**
 * Navigation Component
 * 
 * Language: TypeScript + React
 * 
 * Purpose:
 * - Fixed top navigation bar for the entire website
 * - Provides primary site navigation and mobile menu
 * - Includes social media links and shopping cart
 * - Features dropdown menu for "Get Involved" section
 * 
 * Key Features:
 * - Responsive mobile hamburger menu
 * - Dropdown menu with multiple sub-items
 * - Dynamic social media links from Supabase
 * - Shopping cart with item count badge
 * - Sign in and Visit Us CTA buttons
 * - Semi-transparent background with backdrop blur
 */

import { useState, memo, useCallback, useRef } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Menu, X, ChevronDown, ShoppingCart, Heart, Megaphone } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { useSocialMedia } from "@/hooks/useSocialMedia";
import { supabase } from "@/integrations/supabase/client";
import { useEffect } from "react";
import logo from "@/assets/logo.png";
import { PortalSwitcher } from "@/components/shared/PortalSwitcher";
import { useAuth } from "@/components/auth/AuthProvider";
import { useFeatureFlags } from "@/hooks/useFeatureFlags";
import { useLiveStatus } from "@/hooks/useLiveStatus";
import { useQuickAnnouncement } from "@/hooks/useQuickAnnouncement";
import { isQuickAnnouncementVisible } from "@/lib/quickAnnouncement";

const LiveBadge = () => (
  <span
    className="absolute -top-2.5 -right-2 z-10 inline-flex items-center gap-1 rounded-full bg-destructive px-1.5 py-1 text-[9px] font-bold leading-none tracking-wider text-destructive-foreground shadow-sm ring-2 ring-primary"
    aria-label="Live now"
    title="Live now"
  >
    <span className="relative flex h-1.5 w-1.5 shrink-0">
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-destructive-foreground opacity-75" />
      <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-destructive-foreground" />
    </span>
    LIVE
  </span>
);


export const Navigation = memo(() => {
  const navigate = useNavigate();
  const location = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const [cartItems, setCartItems] = useState(0);
  const [wishlistCount, setWishlistCount] = useState(0);
  const [isGetInvolvedOpen, setIsGetInvolvedOpen] = useState(false);
  const { user, signOut } = useAuth();
  const { isVisible } = useFeatureFlags();
  const { socialLinks } = useSocialMedia();
  const isLive = useLiveStatus();
  const { data: announcement } = useQuickAnnouncement();
  const showAnnouncement = isQuickAnnouncementVisible(announcement?.enabled || false, announcement?.message || "");
  const announcementRef = useRef<HTMLDivElement>(null);
  const [announcementHeight, setAnnouncementHeight] = useState(0);

  useEffect(() => {
    const element = announcementRef.current;
    if (!showAnnouncement || !element) { setAnnouncementHeight(0); return; }
    const update = () => setAnnouncementHeight(element.getBoundingClientRect().height);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [showAnnouncement, announcement?.message]);


  useEffect(() => {
    fetchWishlistCount();

    // Subscribe to wishlist changes (unique channel name avoids re-using a subscribed channel)
    const channel = supabase
      .channel(`wishlist-changes-${Math.random().toString(36).slice(2)}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'wishlist',
        },
        () => {
          fetchWishlistCount();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user]);


  const fetchWishlistCount = async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      setWishlistCount(0);
      return;
    }

    const { count } = await supabase
      .from('wishlist')
      .select('*', { count: 'exact', head: true })
      .eq('user_id', user.id);

    setWishlistCount(count || 0);
  };

  const toggleMenu = useCallback(() => setIsOpen(!isOpen), [isOpen]);
  const closeMenu = useCallback(() => setIsOpen(false), []);
  const toggleGetInvolved = useCallback(() => setIsGetInvolvedOpen(!isGetInvolvedOpen), [isGetInvolvedOpen]);

  const handleAuthClick = useCallback(async () => {
    if (user) {
      await signOut();
      navigate("/");
    } else {
      navigate("/auth");
    }
    closeMenu();
  }, [user, signOut, navigate, closeMenu]);

  // Portal/dashboard pages already provide their own Sign Out control,
  // so avoid rendering a duplicate auth button in the public nav there.
  const isPortalRoute = /^\/(dashboard|admin|pastors|media-dashboard|marketing-dashboard|registration-dashboard|requisitions)/.test(
    location.pathname
  );
  const showAuthButton = !(user && isPortalRoute);


  const allNavItems = [
    { key: "about", name: "ABOUT", href: "/about" },
    { key: "watch", name: "SERMONS", href: "/watch" },
    { key: "events", name: "EVENTS", href: "/events" },
    { key: "give", name: "GIVE", href: "/give" },
    { key: "shop", name: "SHOP", href: "/shop" },
  ];

  const allGetInvolvedItems = [
    { key: "join_family", name: "JOIN THE FAMILY", href: "/join-the-family" },
    { key: "serve_with_us", name: "SERVE WITH US", href: "/serve-with-us" },
    { key: "baptism", name: "BAPTISM", href: "/baptism" },
    { key: "ministries", name: "MINISTRIES", href: "/ministries" },
    { key: "counseling", name: "COUNSELING & MENTAL HEALTH", href: "/counseling-mental-health" },
    { key: "partners", name: "PARTNERS", href: "/partners" },
    { key: "baby_dedication", name: "BABY DEDICATIONS", href: "/baby-dedication" },
    { key: "prophetic_school", name: "PROPHETIC SCHOOL", href: "/prophetic-school" },
    { key: "newsletter", name: "NEWSLETTER", href: "/newsletter" },
    { key: "notice_of_filming", name: "NOTICE OF FILMING", href: "/notice-of-filming" },
    { key: "faq", name: "FAQ", href: "/faq" },
  ];

  const navItems = allNavItems.filter((item) => isVisible(item.key));
  const getInvolvedItems = allGetInvolvedItems.filter((item) => isVisible(item.key));
  const showGetInvolved = isVisible("get_involved") && getInvolvedItems.length > 0;
  const showShop = isVisible("shop");
  const showSignIn = Boolean(user) || isVisible("sign_in_button");


  const isHome = location.pathname === "/";
  const [heroRevealed, setHeroRevealed] = useState<boolean>(() => typeof window !== "undefined" && Boolean((window as any).__heroRevealed));
  useEffect(() => {
    if (!isHome) return;
    setHeroRevealed(Boolean((window as any).__heroRevealed));
    const onReveal = () => setHeroRevealed(true);
    window.addEventListener("hero-revealed", onReveal);
    return () => window.removeEventListener("hero-revealed", onReveal);
  }, [isHome]);
  const navHidden = isHome && !heroRevealed;

  return (
    <>
    <div aria-hidden="true" style={{ height: announcementHeight }} />
    <nav className={`fixed top-0 w-full z-50 bg-primary/95 backdrop-blur-md border-b border-primary-foreground/10 transition-all duration-500 ${navHidden ? "-translate-y-full opacity-0 pointer-events-none" : "translate-y-0 opacity-100"}`}>
      {showAnnouncement && (
        <div ref={announcementRef} role="status" aria-label="Quick announcement"
          className="w-full bg-gradient-amber text-accent-foreground px-4 py-2.5 sm:px-6">
          <div className="flex items-center justify-center gap-3">
            <Megaphone className="h-4 w-4 shrink-0" aria-hidden="true" />
            <p className="min-w-0 break-words text-center text-sm font-semibold leading-6">{announcement?.message}</p>
          </div>
        </div>
      )}
      <div className="w-full px-3 sm:px-5 lg:px-7 xl:px-10 2xl:px-14">
        <div className="flex justify-between items-center h-20 gap-2 sm:gap-3 lg:gap-4">
          {/* Logo + brand identity */}
          <Link to="/" className="flex items-center gap-2 lg:gap-3 min-w-0 flex-shrink-0">
            <img src={logo} alt="TOT International" className="h-11 w-11 lg:h-12 lg:w-12 object-contain flex-shrink-0" />
            <div className="min-w-0 leading-tight">
              <div className="font-display font-semibold text-primary-foreground text-[10px] sm:text-sm lg:text-[clamp(12px,0.9vw,18px)] tracking-wide whitespace-nowrap">
                TENT OF TESTIMONIES INTERNATIONAL
              </div>
              <div className="text-accent text-[8px] sm:text-[10px] lg:text-[clamp(8px,0.6vw,11px)] tracking-[0.25em] uppercase whitespace-nowrap">
                Home of Supernatural Solutions
              </div>
            </div>
          </Link>

          {/* Desktop Navigation */}
          <div className="hidden lg:flex flex-1 min-w-0 items-center justify-center gap-[clamp(4px,0.55vw,14px)]">
            {navItems.map((item) => (
              <Link
                key={item.name}
                to={item.href}
                className={`relative px-[clamp(8px,0.7vw,18px)] py-1.5 rounded-full font-semibold text-[12px] xl:text-[13px] tracking-[0.06em] xl:tracking-[0.08em] transition-all duration-300 ${location.pathname.startsWith(item.href) ? "bg-gradient-amber text-accent-foreground" : "text-primary-foreground/85 hover:text-accent"}`}
              >
                {item.name}
                {item.href === "/watch" && isLive && <LiveBadge />}
              </Link>
            ))}

            {/* Get Involved Dropdown */}
            {showGetInvolved && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="text-white/90 hover:text-white font-semibold text-[12px] xl:text-[13px] tracking-[0.06em] xl:tracking-[0.08em] transition-colors flex items-center gap-1 whitespace-nowrap">
                  GET INVOLVED
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="bg-white dark:bg-gray-800 border-gray-200 dark:border-gray-700 shadow-lg z-50">
                {getInvolvedItems.map((item) => (
                  <DropdownMenuItem key={item.name} asChild>
                    <Link
                      to={item.href}
                      className="text-gray-900 dark:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-700 font-semibold text-sm tracking-wide cursor-pointer block px-4 py-2"
                    >
                      {item.name}
                    </Link>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
            )}

          </div>

          {/* Right cluster: icons + CTAs */}
          <div className="hidden lg:flex items-center gap-[clamp(6px,0.5vw,16px)] flex-shrink-0">
            {/* Social Links — shown together with the divider so nothing vanishes independently of zoom */}
            <div className="hidden xl:flex items-center gap-[clamp(6px,0.45vw,12px)] pr-[clamp(6px,0.5vw,14px)] border-r border-white/15">
              {socialLinks.map((social) => (
                <a
                  key={social.platform}
                  href={social.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-white/70 hover:text-white transition-colors"
                  aria-label={social.platform}
                >
                  <social.icon className="h-4 w-4" />
                </a>
              ))}
            </div>

            {/* Wishlist & Cart Icons */}
            {showShop && (
            <div className="flex items-center gap-2 xl:gap-3">
              <Link to="/wishlist" className="relative text-white/80 hover:text-white transition-colors" aria-label="Wishlist">
                <Heart className="h-[18px] w-[18px]" />
                {wishlistCount > 0 && (
                  <span className="absolute -top-2 -right-2 bg-red-500 text-white text-[10px] rounded-full h-4 w-4 flex items-center justify-center">
                    {wishlistCount}
                  </span>
                )}
              </Link>
              <Link to="/shop" className="relative text-white/80 hover:text-white transition-colors" aria-label="Cart">
                <ShoppingCart className="h-[18px] w-[18px]" />
                {cartItems > 0 && (
                  <span className="absolute -top-2 -right-2 bg-red-500 text-white text-[10px] rounded-full h-4 w-4 flex items-center justify-center">
                    {cartItems}
                  </span>
                )}
              </Link>
            </div>
            )}

            {/* CTAs */}
            <PortalSwitcher variant="outline" className="bg-transparent text-white hover:bg-white hover:text-black font-semibold border-white/30 h-9 px-2 xl:px-3" />
            {showAuthButton && showSignIn && (
              <Button variant="ghost" className="text-white hover:bg-white/10 font-semibold h-9 px-2 xl:px-3" onClick={handleAuthClick}>
                {user ? "SIGN OUT" : "SIGN IN"}
              </Button>
            )}

            <Button className="font-semibold h-9 px-3.5 xl:px-5" asChild>
              <Link to="/visit-us">VISIT US</Link>
            </Button>
          </div>

          {/* Mobile menu button */}
          <div className="lg:hidden">
            <Button variant="ghost" size="icon" onClick={toggleMenu} className="text-white">
              {isOpen ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
            </Button>
          </div>
        </div>

        {/* Mobile Navigation */}
        {isOpen && (
          <div className="lg:hidden bg-primary backdrop-blur-md overflow-y-auto" style={{ maxHeight: `calc(100dvh - 5rem - ${announcementHeight}px)` }}>
            <div className="px-2 pt-2 pb-6 space-y-4">
              {navItems.map((item) => (
                <Link
                  key={item.name}
                  to={item.href}
                  className="block px-3 py-3 text-white hover:text-gray-300 font-bold text-lg tracking-wide"
                  onClick={closeMenu}
                >
                  <span className="relative inline-block pr-3">
                    {item.name}
                    {item.href === "/watch" && isLive && <LiveBadge />}
                  </span>
                </Link>
              ))}

              {showAuthButton && showSignIn && (
                <button
                  className="block w-full text-left px-3 py-3 text-white hover:text-gray-300 font-bold text-lg tracking-wide"
                  onClick={handleAuthClick}
                >
                  {user ? "SIGN OUT" : "SIGN IN"}
                </button>
              )}

              {/* Mobile Get Involved Collapsible Section */}
              {showGetInvolved && (
              <Collapsible open={isGetInvolvedOpen} onOpenChange={toggleGetInvolved}>
                <CollapsibleTrigger className="flex items-center justify-between w-full px-3 py-3 text-white hover:text-gray-300 font-bold text-lg tracking-wide">
                  GET INVOLVED
                  <ChevronDown className={`h-5 w-5 transition-transform ${isGetInvolvedOpen ? "rotate-180" : ""}`} />
                </CollapsibleTrigger>
                <CollapsibleContent className="ml-4 space-y-2">
                  {getInvolvedItems.map((item) => (
                    <Link
                      key={item.name}
                      to={item.href}
                      className="block py-2 px-3 text-white hover:text-gray-300 font-medium text-base tracking-wide"
                      onClick={closeMenu}
                    >
                      {item.name}
                    </Link>
                  ))}
                </CollapsibleContent>
              </Collapsible>
              )}


              {/* Mobile Social Links */}
              <div className="px-3 py-3">
                <div className="text-white font-bold text-lg tracking-wide mb-2">FOLLOW US</div>
                <div className="flex space-x-4">
                  {socialLinks.map((social) => (
                    <a
                      key={social.platform}
                      href={social.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-white hover:text-gray-300 transition-colors"
                      aria-label={social.platform}
                    >
                      <social.icon className="h-6 w-6" />
                    </a>
                  ))}
                </div>
              </div>

              {/* Mobile Cart */}
              {showShop && (
              <div className="px-3 py-3">
                <Link
                  to="/shop"
                  className="flex items-center text-white hover:text-gray-300 font-bold text-lg tracking-wide"
                  onClick={closeMenu}
                >
                  <ShoppingCart className="h-6 w-6 mr-2" />
                  CART
                  {cartItems > 0 && (
                    <span className="ml-2 bg-red-500 text-white text-xs rounded-full h-5 w-5 flex items-center justify-center">
                      {cartItems}
                    </span>
                  )}
                </Link>
              </div>
              )}


              <div className="pt-4 px-3 space-y-3">
                <div className="flex justify-center">
                  <PortalSwitcher variant="outline" className="w-full bg-white text-black hover:bg-gray-100 font-semibold border-white" />
                </div>
                <Button className="w-full font-bold" asChild>
                  <Link to="/visit-us" onClick={closeMenu}>
                    VISIT US
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>
    </nav>
    </>
  );
});

Navigation.displayName = "Navigation";
