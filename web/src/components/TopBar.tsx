import { Box, Button, Container, Flex, Text } from '@radix-ui/themes';
import { Bookmark, Dices, Settings2 } from 'lucide-react';
import { Link, useLocation } from 'react-router';

export function TopBar() {
  const { pathname } = useLocation();
  const isBookmarks = pathname === '/bookmarks';
  const isAdmin = pathname === '/admin';

  return (
    <Box asChild className="sift-header">
      <header>
        <Container size="4" px={{ initial: '4', sm: '6' }} py="3">
          <Flex align="center" justify="between" gap="3" wrap="wrap">
            <Link to="/" className="sift-brand-link">
              <Flex align="center" gap="3">
                <span className="sift-brand-mark">
                  <Dices size={16} strokeWidth={2} />
                </span>
                <Flex direction="column">
                  <Text size="3" weight="bold" style={{ letterSpacing: '-0.02em' }}>
                    Sift
                  </Text>
                  <Text size="1" color="gray" style={{ lineHeight: 1.1 }}>
                    Curated technical randomizer
                  </Text>
                </Flex>
              </Flex>
            </Link>

            <Flex asChild align="center" gap="2">
              <nav aria-label="Primary">
                <Button
                  asChild
                  size="2"
                  variant={isBookmarks ? 'solid' : 'outline'}
                  highContrast={isBookmarks}
                >
                  <Link to="/bookmarks">
                    <Bookmark
                      size={15}
                      strokeWidth={2}
                      fill={isBookmarks ? 'currentColor' : 'none'}
                    />
                    Bookmarks
                  </Link>
                </Button>

                <Button
                  asChild
                  size="2"
                  variant={isAdmin ? 'solid' : 'outline'}
                  highContrast={isAdmin}
                >
                  <Link to="/admin">
                    <Settings2 size={15} strokeWidth={2} />
                    Admin
                  </Link>
                </Button>
              </nav>
            </Flex>
          </Flex>
        </Container>
      </header>
    </Box>
  );
}
